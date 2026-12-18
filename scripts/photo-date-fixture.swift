import ImageIO
import Foundation

let path = URL(fileURLWithPath: CommandLine.arguments[1])
let source = CGImageSourceCreateWithURL(path as CFURL, nil)!
let output = NSMutableData()
let destination = CGImageDestinationCreateWithData(output, CGImageSourceGetType(source)!, 1, nil)!
let exif = [kCGImagePropertyExifDateTimeOriginal: "2020:02:29 23:59:59"]
CGImageDestinationAddImageFromSource(destination, source, 0, [kCGImagePropertyExifDictionary: exif] as CFDictionary)
precondition(CGImageDestinationFinalize(destination))
try output.write(to: path)
