import AppKit
import ImageIO
import Photos
import UniformTypeIdentifiers

struct PhotoRequest: Decodable {
    let action: String
    var path: String?
    var identifier: String?
    var offset: Int?
}

struct PhotoError: LocalizedError {
    let text: String
    init(_ text: String) { self.text = text }
    var errorDescription: String? { text }
}

func json(_ value: Any) throws -> Data {
    try JSONSerialization.data(withJSONObject: value)
}

func encode(_ image: CGImage, format: UTType) throws -> Data {
    let data = NSMutableData()
    guard let destination = CGImageDestinationCreateWithData(data, format.identifier as CFString, 1, nil)
    else { throw PhotoError("Не удалось создать превью.") }
    let properties = format == .jpeg ? [kCGImageDestinationLossyCompressionQuality: 0.88] as CFDictionary : nil
    CGImageDestinationAddImage(destination, image, properties)
    guard CGImageDestinationFinalize(destination) else { throw PhotoError("Не удалось сохранить превью.") }
    return data as Data
}

func thumbnail(_ source: CGImageSource, size: Int) -> CGImage? {
    CGImageSourceCreateThumbnailAtIndex(source, CGImageSourceGetPrimaryImageIndex(source), [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: size
    ] as CFDictionary)
}

func localImage(_ request: PhotoRequest) throws -> Data {
    let url = URL(fileURLWithPath: request.path ?? "")
    guard let source = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
          let identifier = CGImageSourceGetType(source) as String?,
          CGImageSourceGetStatus(source) == .statusComplete else { throw PhotoError("Не удалось прочитать снимок.") }
    let formats = [UTType.jpeg.identifier: "jpg", UTType.png.identifier: "png",
                   UTType.heic.identifier: "heic", UTType.heif.identifier: "heif"]
    guard let format = formats[identifier] else { throw PhotoError("Поддерживаются только HEIC/HEIF, JPEG и PNG.") }
    if request.action == "preview" {
        guard let image = thumbnail(source, size: 1800)
        else { throw PhotoError("Не удалось прочитать снимок.") }
        return try encode(image, format: .png)
    }
    let index = CGImageSourceGetPrimaryImageIndex(source)
    let properties = CGImageSourceCopyPropertiesAtIndex(source, index, nil) as? [CFString: Any]
    guard let width = properties?[kCGImagePropertyPixelWidth] as? Double, width > 0,
          let height = properties?[kCGImagePropertyPixelHeight] as? Double, height > 0,
          request.action != "validate" || thumbnail(source, size: 256) != nil
    else { throw PhotoError("Не удалось прочитать снимок.") }
    let orientation = properties?[kCGImagePropertyOrientation] as? Int ?? 1
    var result: [String: Any] = ["format": format, "ratio": (5...8).contains(orientation) ? height / width : width / height]
    if request.action == "validate",
       let exif = properties?[kCGImagePropertyExifDictionary] as? [CFString: Any],
       let original = exif[kCGImagePropertyExifDateTimeOriginal] as? String {
        result["date"] = String(original.prefix(10)).replacingOccurrences(of: ":", with: "-")
    }
    return try json(result)
}

func authorization() -> PHAuthorizationStatus {
    let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
    guard status == .notDetermined else { return status }
    let done = DispatchSemaphore(value: 0)
    var result = status
    DispatchQueue.main.async {
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { value in
            result = value
            done.signal()
        }
    }
    done.wait()
    return result
}

func gallery(_ request: PhotoRequest) throws -> Data {
    guard let description = Bundle.main.object(forInfoDictionaryKey: "NSPhotoLibraryUsageDescription") as? String,
          !description.isEmpty else {
        if request.action == "gallery" {
            return try json(["allowed": false, "items": [], "total": 0])
        }
        throw PhotoError("Нет доступа к медиатеке.")
    }
    if request.action == "gallery" {
        let status = authorization()
        guard status == .authorized || status == .limited else {
            return try json(["allowed": false, "items": [], "total": 0])
        }
        let options = PHFetchOptions()
        options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        let assets = PHAsset.fetchAssets(with: .image, options: options)
        let start = max(0, min(assets.count, request.offset ?? 0))
        let items: [[String: Any]] = (start..<min(assets.count, start + 96)).map { index in
            let asset = assets.object(at: index)
            return ["id": asset.localIdentifier, "date": asset.creationDate?.timeIntervalSince1970 as Any? ?? NSNull()]
        }
        return try json(["allowed": true, "items": items, "total": assets.count])
    }
    let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
    guard status == .authorized || status == .limited else { throw PhotoError("Нет доступа к медиатеке.") }
    guard let identifier = request.identifier,
          let asset = PHAsset.fetchAssets(withLocalIdentifiers: [identifier], options: nil).firstObject
    else { throw PhotoError("Снимок больше недоступен в медиатеке.") }
    if request.action == "galleryPreview" {
        let options = PHImageRequestOptions()
        options.version = .current
        options.deliveryMode = .highQualityFormat
        options.resizeMode = .exact
        options.isNetworkAccessAllowed = true
        let done = DispatchSemaphore(value: 0)
        let lock = NSLock()
        var image: CGImage?
        var finished = false
        let manager = PHImageManager.default()
        let delivery = manager.requestImage(for: asset, targetSize: CGSize(width: 384, height: 384),
                                            contentMode: .aspectFill, options: options) { photo, info in
            let failed = info?[PHImageCancelledKey] as? Bool == true || info?[PHImageErrorKey] != nil
            guard failed || info?[PHImageResultIsDegradedKey] as? Bool != true else { return }
            let pixels = failed ? nil : photo?.cgImage(forProposedRect: nil, context: nil, hints: nil)
            lock.lock()
            defer { lock.unlock() }
            if !finished {
                image = pixels
                finished = true
                done.signal()
            }
        }
        _ = done.wait(timeout: .now() + .seconds(8))
        lock.lock()
        let preview = image
        finished = true
        lock.unlock()
        manager.cancelImageRequest(delivery)
        guard let preview else { throw PhotoError("Не удалось получить превью снимка.") }
        return try encode(preview, format: .jpeg)
    }
    let resources = PHAssetResource.assetResources(for: asset)
    guard let resource = resources.first(where: { $0.type == .photo }), let path = request.path
    else { throw PhotoError("Не найден оригинал снимка.") }
    let options = PHAssetResourceRequestOptions()
    options.isNetworkAccessAllowed = true
    let done = DispatchSemaphore(value: 0)
    var failure: Error?
    PHAssetResourceManager.default().writeData(for: resource, toFile: URL(fileURLWithPath: path), options: options) { error in
        failure = error
        done.signal()
    }
    done.wait()
    if failure != nil { throw PhotoError("Не удалось загрузить оригинал из «Фото». Для снимков из iCloud проверьте подключение.") }
    var result: [String: Any] = ["name": (resource.originalFilename as NSString).lastPathComponent]
    if let date = asset.creationDate { result["createdAt"] = date.timeIntervalSince1970 * 1000 }
    return try json(result)
}

@_cdecl("bludo_run")
public func runPhotoWork(_ input: UnsafeRawPointer, _ count: Int, _ outputCount: UnsafeMutablePointer<Int>,
                         _ failed: UnsafeMutablePointer<Int32>) -> UnsafeMutableRawPointer {
    let output: Data
    do {
        let request = try JSONDecoder().decode(PhotoRequest.self, from: Data(bytes: input, count: count))
        switch request.action {
        case let action where action.hasPrefix("gallery"):
            output = try gallery(request)
        default:
            output = try localImage(request)
        }
    } catch {
        failed.pointee = 1
        output = Data(error.localizedDescription.utf8)
    }
    outputCount.pointee = output.count
    let bytes = malloc(max(1, output.count))!
    output.copyBytes(to: bytes.assumingMemoryBound(to: UInt8.self), count: output.count)
    return bytes
}
