import Foundation
import CoreGraphics
import ImageIO

let paths = Array(CommandLine.arguments.dropFirst())
precondition([3, 4].contains(paths.count))
let columns = paths.count == 3 ? 3 : 2
let width = columns == 3 ? 272 : 320
let height = columns == 3 ? 432 : 320
let color = CGColorSpaceCreateDeviceRGB()
let ctx = CGContext(data: nil, width: columns * width, height: paths.count / columns * height, bitsPerComponent: 8, bytesPerRow: 0, space: color, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
ctx.setFillColor(gray: 0.35, alpha: 1)
ctx.fill(CGRect(x: 0, y: 0, width: ctx.width, height: ctx.height))
ctx.interpolationQuality = .high
for (index, path) in paths.enumerated() {
    let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil)!
    let options = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: height] as CFDictionary
    let photo = CGImageSourceCreateThumbnailAtIndex(source, 0, options)!
    let scale = min(CGFloat(width - 4) / CGFloat(photo.width), CGFloat(height - 4) / CGFloat(photo.height))
    let w = CGFloat(photo.width) * scale
    let h = CGFloat(photo.height) * scale
    let x = CGFloat(index % columns * width) + (CGFloat(width) - w) / 2
    let y = CGFloat(ctx.height - (index / columns + 1) * height) + (CGFloat(height) - h) / 2
    ctx.draw(photo, in: CGRect(x: x, y: y, width: w, height: h))
}
let bytes = NSMutableData()
let output = CGImageDestinationCreateWithData(bytes, "public.jpeg" as CFString, 1, nil)!
CGImageDestinationAddImage(output, ctx.makeImage()!, [kCGImageDestinationLossyCompressionQuality: 0.92] as CFDictionary)
precondition(CGImageDestinationFinalize(output))
FileHandle.standardOutput.write(bytes as Data)
