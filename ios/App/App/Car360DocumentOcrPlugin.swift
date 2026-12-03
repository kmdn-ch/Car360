import Foundation
import UIKit
import Vision
import ImageIO
import Capacitor

/// 100% on-device offline OCR plugin for iOS powered by Apple Vision
/// (VNRecognizeTextRequest .accurate — built into iOS 15+, zero cloud API).
/// Preserves horizontal table rows and multi-column alignment via bounding-box clustering.
@objc(Car360DocumentOcrPlugin)
public class Car360DocumentOcrPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "Car360DocumentOcrPlugin"
    public let jsName = "Car360DocumentOcr"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "recognizeImage", returnType: CAPPluginReturnPromise)
    ]

    private struct PositionedObservation {
        let midY: CGFloat
        let minX: CGFloat
        let height: CGFloat
        let text: String
    }

    @objc public func recognizeImage(_ call: CAPPluginCall) {
        guard var base64 = call.getString("base64"), !base64.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            call.reject("Missing base64 image payload")
            return
        }

        if base64.hasPrefix("data:"), let commaIndex = base64.firstIndex(of: ",") {
            base64 = String(base64[base64.index(after: commaIndex)...])
        }

        guard let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters),
              let image = UIImage(data: data),
              let cgImage = image.cgImage else {
            call.reject("Unable to decode base64 image payload")
            return
        }

        let orientation = Self.cgOrientation(from: image.imageOrientation)
        let requestedLangs = (call.getArray("languages", String.self) ?? ["fr", "de", "it", "en"])
        let visionLanguages = Self.mapVisionLanguages(requestedLangs)

        DispatchQueue.global(qos: .userInitiated).async {
            let request = VNRecognizeTextRequest { req, error in
                if let error = error {
                    call.reject("Apple Vision OCR failed: \(error.localizedDescription)")
                    return
                }

                let observations = (req.results as? [VNRecognizedTextObservation]) ?? []
                let structuredText = Self.reconstructStructuredRows(from: observations)

                call.resolve([
                    "pages": [
                        [
                            "pageNumber": 1,
                            "rawText": structuredText
                        ]
                    ]
                ])
            }

            request.recognitionLevel = .accurate
            request.usesLanguageCorrection = true
            request.recognitionLanguages = visionLanguages

            let handler = VNImageRequestHandler(
                cgImage: cgImage,
                orientation: orientation,
                options: [:]
            )

            do {
                try handler.perform([request])
            } catch {
                call.reject("Apple Vision handler error: \(error.localizedDescription)")
            }
        }
    }

    private static func mapVisionLanguages(_ codes: [String]) -> [String] {
        var result: [String] = []
        for code in codes {
            switch code.lowercased() {
            case "fr":
                result.append(contentsOf: ["fr-CH", "fr-FR"])
            case "de":
                result.append(contentsOf: ["de-CH", "de-DE"])
            case "it":
                result.append(contentsOf: ["it-CH", "it-IT"])
            case "en":
                result.append("en-US")
            default:
                result.append(code)
            }
        }
        return result.isEmpty ? ["fr-CH", "fr-FR", "de-CH", "it-CH", "en-US"] : result
    }

    private static func cgOrientation(from uiOrientation: UIImage.Orientation) -> CGImagePropertyOrientation {
        switch uiOrientation {
        case .up: return .up
        case .down: return .down
        case .left: return .left
        case .right: return .right
        case .upMirrored: return .upMirrored
        case .downMirrored: return .downMirrored
        case .leftMirrored: return .leftMirrored
        case .rightMirrored: return .rightMirrored
        @unknown default: return .up
        }
    }

    /// Groups Vision observations (origin at bottom-left, normalized 0..1) into horizontal rows.
    private static func reconstructStructuredRows(from observations: [VNRecognizedTextObservation]) -> String {
        var items: [PositionedObservation] = []
        items.reserveCapacity(observations.count)

        for obs in observations {
            guard let topCandidate = obs.topCandidates(1).first else { continue }
            let trimmed = topCandidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.isEmpty { continue }
            let box = obs.boundingBox
            items.append(
                PositionedObservation(
                    midY: box.midY,
                    minX: box.minX,
                    height: max(0.008, box.height),
                    text: trimmed
                )
            )
        }

        if items.isEmpty {
            return ""
        }

        // Vision Y grows upward: sort descending by midY (top to bottom)
        items.sort { a, b in
            if abs(a.midY - b.midY) > 0.004 {
                return a.midY > b.midY
            }
            return a.minX < b.minX
        }

        var rows: [[PositionedObservation]] = []
        for item in items {
            if let lastIndex = rows.indices.last, let anchor = rows[lastIndex].first {
                let tolerance = max(0.008, min(anchor.height, item.height) * 0.6)
                if abs(item.midY - anchor.midY) <= tolerance {
                    rows[lastIndex].append(item)
                    continue
                }
            }
            rows.append([item])
        }

        let lines = rows.map { row -> String in
            let ordered = row.sorted { $0.minX < $1.minX }
            return ordered.map(\.text).joined(separator: "  ")
        }

        return lines.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
