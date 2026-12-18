import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

precondition(CommandLine.arguments.count == 2, "Укажите новый каталог для тестовых снимков")
let root = URL(fileURLWithPath: CommandLine.arguments[1])
for library in ["bludo", "progress-photos"] {
    precondition(!FileManager.default.fileExists(atPath: root.appendingPathComponent(library).path),
                 "Каталог фотоленты уже существует")
}
let formats: [UTType] = [.jpeg, .jpeg, .png, .heic]
let sizes = [(3024,4032), (2880,1620), (1440,1440), (1536,2048), (1920,1080)]
for n in 0..<80 {
    try autoreleasepool {
        let (w,h) = sizes[n % sizes.count]
        let type = formats[n % formats.count]
        let directory = root.appendingPathComponent(n < 40 ? "bludo/Entries" : "progress-photos/Entries")
        let id = String(format: "00000000-0000-4000-8000-%012d", n + 1)
        let entry = directory.appendingPathComponent(id)
        try FileManager.default.createDirectory(at: entry, withIntermediateDirectories: true)
        let filename = "photo." + type.preferredFilenameExtension!
        let url = entry.appendingPathComponent(filename)
        let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
        var seed = UInt64(n + 1)
        func value() -> CGFloat {
            seed = seed &* 6364136223846793005 &+ 1
            return CGFloat(seed >> 32) / CGFloat(UInt32.max)
        }
        context.setFillColor(red: value(), green: value(), blue: value(), alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: w, height: h))
        for _ in 0..<700 {
            let r = value() * CGFloat(w) * 0.3
            context.setFillColor(red: value(), green: value(), blue: value(), alpha: 0.54)
            context.fillEllipse(in: CGRect(x: value() * CGFloat(w) - r/2, y: value() * CGFloat(h) - r/2, width: r, height: r))
        }
        let destination = CGImageDestinationCreateWithURL(url as CFURL, type.identifier as CFString, 1, nil)!
        CGImageDestinationAddImage(destination, context.makeImage()!, nil)
        precondition(CGImageDestinationFinalize(destination))
        let metadata: [String:Any] = ["id": id, "filename": filename, "addedAt": 818000000 - n * 86400]
        try JSONSerialization.data(withJSONObject: metadata).write(to: entry.appendingPathComponent("metadata.json"))
    }
}
