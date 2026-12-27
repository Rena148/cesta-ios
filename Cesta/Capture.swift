import AVFoundation
import CoreImage
import Speech
import UIKit
import Vision
import VisionKit

enum Capture {
    private static let imageContext = CIContext(options: [.cacheIntermediates: false])

    static func foreground(_ message: JSONObject) throws -> String? {
        guard #available(iOS 17.0, *),
              let encoded = message["image"] as? String, encoded.utf8.count <= 8_000_000,
              let data = Data(base64Encoded: encoded) else { return nil }
        let handler = VNImageRequestHandler(data: data, options: [:])
        let request = VNGenerateForegroundInstanceMaskRequest()
        try handler.perform([request])
        guard let result = request.results?.first, !result.allInstances.isEmpty else { return nil }
        // Keep multipacks together. The client checks coverage before trimming the alpha bounds.
        let pixels = try result.generateMaskedImage(ofInstances: result.allInstances, from: handler,
                                                    croppedToInstancesExtent: false)
        let output = CIImage(cvPixelBuffer: pixels)
        guard let image = imageContext.createCGImage(output, from: output.extent),
              let png = UIImage(cgImage: image).pngData() else { return nil }
        return "data:image/png;base64," + png.base64EncodedString()
    }

    static func isShelfQR(_ value: String) -> Bool {
        value.utf8.count <= 2048 && value.trimmingCharacters(in: .whitespacesAndNewlines)
            .range(of: #"\A(?i:(?:https://)?w-mt\.co/q/)[A-Za-z0-9_-]{6,40}/?(?:[?#].*)?\z"#,
                   options: .regularExpression) != nil
    }

    // Coordinates in image pixels with the origin at bottom left. The price
    // and heading sit to the left of the QR on the US hanging shelf label.
    static func tagRegions(_ qr: CGRect, in image: CGRect) -> (price: CGRect, title: CGRect) {
        func region(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect {
            let rect = CGRect(x: qr.minX + x * qr.width, y: qr.minY + y * qr.height,
                              width: w * qr.width, height: h * qr.height).integral
            // Missing leading digits can turn $14.98 into a plausible $4.98.
            guard rect.minX >= image.minX else { return .null }
            return rect.intersection(image)
        }
        return (region(-2.55, -0.27, 1.63, 1.29), region(-2.56, 1.11, 2.83, 0.44))
    }

    private static func tagText(_ image: CIImage, qr: CGRect) -> JSONObject {
        let regions = tagRegions(qr, in: image.extent)
        func read(_ rect: CGRect) -> String {
            guard rect.width >= 42, rect.height >= 14,
                  let cg = imageContext.createCGImage(image, from: rect) else { return "" }
            let request = VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.recognitionLanguages = ["en-US"]
            request.usesLanguageCorrection = false
            do { try VNImageRequestHandler(cgImage: cg, options: [:]).perform([request]) }
            catch { return "" }
            // Superscript cents may occupy a different line. Read left to right.
            return (request.results ?? []).sorted { $0.boundingBox.minX < $1.boundingBox.minX }
                .compactMap { $0.topCandidates(1).first?.string }.joined(separator: " ")
        }
        return ["priceText": read(regions.price), "title": read(regions.title)]
    }

    private static func scan(_ image: CIImage, matching target: String? = nil) -> [JSONObject] {
        let request = VNDetectBarcodesRequest()
        if target != nil { request.symbologies = [.qr] }
        try? VNImageRequestHandler(ciImage: image, options: [:]).perform([request])
        var codes = [(value: String, upce: Bool, bounds: CGRect)]()
        for result in request.results ?? [] {
            guard let code = result.payloadStringValue, !code.isEmpty, target == nil || target == code else { continue }
            let box = VNImageRectForNormalizedRect(result.boundingBox, Int(image.extent.width), Int(image.extent.height))
            codes.append((code, result.symbology == .upce, box))
        }
        // A nearby UPC can be easier to read than a small shelf QR.
        if !codes.contains(where: { isShelfQR($0.value) }),
           let detector = CIDetector(ofType: CIDetectorTypeQRCode,
                                     context: CIContext(options: [.useSoftwareRenderer: true]),
                                     options: [CIDetectorAccuracy: CIDetectorAccuracyHigh]) {
            for feature in detector.features(in: image) {
                guard let code = (feature as? CIQRCodeFeature)?.messageString,
                      target == nil || target == code, !codes.contains(where: { $0.value == code }) else { continue }
                codes.append((code, false, feature.bounds))
            }
        }
        var remaining = 6
        return codes.map { code in
            var result: JSONObject = ["value": code.value, "upce": code.upce]
            if isShelfQR(code.value), remaining > 0 {
                remaining -= 1
                result["tag"] = tagText(image, qr: code.bounds)
            }
            return result
        }
    }

    static func liveTag(_ photo: UIImage, value: String) -> JSONObject? {
        // Normalize the camera's EXIF orientation before locating the same QR again.
        let scale = min(1, 3200 / max(photo.size.width, photo.size.height))
        let size = CGSize(width: photo.size.width * scale, height: photo.size.height * scale)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let upright = UIGraphicsImageRenderer(size: size, format: format).image { _ in
            photo.draw(in: CGRect(origin: .zero, size: size))
        }
        guard let cg = upright.cgImage else { return nil }
        return scan(CIImage(cgImage: cg), matching: value).first
    }

    static func recognize(_ message: JSONObject) throws -> Any {
        guard let encoded = message["image"] as? String, let data = Data(base64Encoded: encoded) else { throw CestaError.invalid }
        if message["op"] as? String == "scan" {
            guard let image = CIImage(data: data) else { throw CestaError.invalid }
            return scan(image)
        }
        let handler = VNImageRequestHandler(data: data, options: [:])
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.recognitionLanguages = ["es-ES", "en-US"]
        request.usesLanguageCorrection = false
        try handler.perform([request])
        // Vision often returns amounts as a separate observation in the same row.
        var lines = [(y: CGFloat, height: CGFloat, words: [(CGFloat, String)])]()
        for box in (request.results ?? []).sorted(by: { $0.boundingBox.midY > $1.boundingBox.midY }) {
            guard let text = box.topCandidates(1).first?.string else { continue }
            let b = box.boundingBox
            if let last = lines.last, abs(last.y - b.midY) < 0.55 * max(b.height, last.height) {
                lines[lines.count - 1].words.append((b.minX, text))
            } else {
                lines.append((b.midY, b.height, [(b.minX, text)]))
            }
        }
        return lines.map { line in
            line.words.sorted { $0.0 < $1.0 }.map { $0.1 }.joined(separator: " ")
        }.joined(separator: "\n")
    }
}

typealias BridgeReply = (Any?, String?) -> Void

struct ScanTarget {
    let value: String
    let upce: Bool
    let center: CGPoint

    static func closest(_ candidates: [ScanTarget], in view: CGRect) -> ScanTarget? {
        let radius = min(view.width, view.height) * 0.19
        func distance(_ item: ScanTarget) -> CGFloat {
            hypot(item.center.x - view.midX, item.center.y - view.midY)
        }
        let nearby = candidates.filter { distance($0) <= radius }.sorted { distance($0) < distance($1) }
        guard let first = nearby.first else { return nil }
        if nearby.count > 1 && distance(nearby[1]) - distance(first) < radius * 0.18 { return nil }
        return first
    }
}

@available(iOS 16.0, *)
final class ProductScanner: UINavigationController, DataScannerViewControllerDelegate {
    private let scanner = DataScannerViewController(
        recognizedDataTypes: [.barcode()],
        qualityLevel: .accurate,
        recognizesMultipleItems: true,
        isGuidanceEnabled: false,
        isHighlightingEnabled: true
    )
    private var completion: BridgeReply?
    private var focused: ScanTarget?
    private var dwell: Timer?
    private var reading = false
    private let guide = UIView()

    static func present(from presenter: UIViewController, reply: @escaping BridgeReply) {
        guard DataScannerViewController.isSupported else {
            reply(nil, "Usa una foto o escribe el código")
            return
        }
        if AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined {
            AVCaptureDevice.requestAccess(for: .video) { granted in
                DispatchQueue.main.async {
                    if granted { ProductScanner.present(from: presenter, reply: reply) }
                    else { reply(nil, "Permiso de cámara denegado") }
                }
            }
            return
        }
        guard DataScannerViewController.isAvailable, presenter.viewIfLoaded?.window != nil,
              presenter.presentedViewController == nil else {
            reply(nil, "Cámara no disponible")
            return
        }
        let controller = ProductScanner()
        controller.completion = reply
        controller.modalPresentationStyle = .fullScreen
        let reader = controller.scanner
        reader.delegate = controller
        reader.navigationItem.title = "Centra el QR o las barras"
        reader.navigationItem.leftBarButtonItem = UIBarButtonItem(
            barButtonSystemItem: .cancel, target: controller, action: #selector(ProductScanner.cancelScan)
        )
        controller.setViewControllers([reader], animated: false)
        presenter.present(controller, animated: true) {
            let guide = controller.guide
            guide.isUserInteractionEnabled = false
            guide.translatesAutoresizingMaskIntoConstraints = false
            guide.layer.borderColor = UIColor.white.cgColor
            guide.layer.borderWidth = 2
            guide.layer.cornerRadius = 10
            reader.overlayContainerView.addSubview(guide)
            let overlay = reader.overlayContainerView
            NSLayoutConstraint.activate([
                guide.centerXAnchor.constraint(equalTo: overlay.centerXAnchor),
                guide.centerYAnchor.constraint(equalTo: overlay.centerYAnchor),
                guide.widthAnchor.constraint(equalTo: overlay.widthAnchor, multiplier: 0.38),
                guide.heightAnchor.constraint(equalTo: guide.widthAnchor)
            ])
            do { try reader.startScanning() }
            catch { controller.finish(error: "Cámara no disponible") }
        }
    }

    func dataScanner(_ dataScanner: DataScannerViewController, didTapOn item: RecognizedItem) {
        if let target = target(for: item) { read(target) }
    }

    func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem],
                     allItems: [RecognizedItem]) { focus(allItems) }
    func dataScanner(_ dataScanner: DataScannerViewController, didUpdate updatedItems: [RecognizedItem],
                     allItems: [RecognizedItem]) { focus(allItems) }
    func dataScanner(_ dataScanner: DataScannerViewController, didRemove removedItems: [RecognizedItem],
                     allItems: [RecognizedItem]) { focus(allItems) }

    private func target(for item: RecognizedItem) -> ScanTarget? {
        guard case .barcode(let barcode) = item, let value = barcode.payloadStringValue, !value.isEmpty else { return nil }
        let b = barcode.bounds
        let center = CGPoint(x: (b.topLeft.x + b.bottomRight.x) / 2, y: (b.topLeft.y + b.bottomRight.y) / 2)
        return ScanTarget(value: value, upce: barcode.observation.symbology == .upce, center: center)
    }

    private func focus(_ items: [RecognizedItem]) {
        guard completion != nil, !reading else { return }
        let next = ScanTarget.closest(items.compactMap { target(for: $0) }, in: scanner.view.bounds)
        guard focused?.value != next?.value else { return }
        dwell?.invalidate()
        focused = next
        guide.layer.borderColor = next == nil ? UIColor.white.cgColor : UIColor.systemMint.cgColor
        guard let next = next else { return }
        dwell = Timer.scheduledTimer(withTimeInterval: 0.45, repeats: false) { [weak self] _ in
            Task { @MainActor in
                guard let self = self, self.focused?.value == next.value else { return }
                self.read(next)
            }
        }
    }

    private func read(_ target: ScanTarget) {
        guard completion != nil, !reading else { return }
        reading = true
        dwell?.invalidate()
        let fallback: JSONObject = ["value": target.value, "upce": target.upce]
        guard Capture.isShelfQR(target.value) else { finish(fallback); return }
        scanner.navigationItem.title = "Leyendo etiqueta…"
        Task { @MainActor in
            guard let photo = try? await scanner.capturePhoto(), completion != nil else {
                finish(fallback)
                return
            }
            let result = await Task.detached(priority: .userInitiated) {
                Capture.liveTag(photo, value: target.value)
            }.value
            finish(result ?? fallback)
        }
    }

    func dataScanner(_ dataScanner: DataScannerViewController,
                     becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable) {
        finish(error: "Cámara no disponible")
    }

    @objc private func cancelScan() { finish() }

    private func finish(_ result: JSONObject? = nil, error: String? = nil) {
        guard let reply = completion else { return }
        completion = nil
        dwell?.invalidate()
        scanner.stopScanning()
        dismiss(animated: true) { reply(result, error) }
    }
}

final class Dictation {
    private var task: SFSpeechRecognitionTask?
    private var recognizer: SFSpeechRecognizer?
    private var reply: BridgeReply?
    private let engine = AVAudioEngine()
    private var installed = false
    private var alert: UIAlertController?
    private var transcript = ""

    func start(from vc: UIViewController, reply: @escaping BridgeReply) {
        guard self.reply == nil, let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "es-MX")),
              recognizer.supportsOnDeviceRecognition else { reply(nil, "Dictado local no disponible"); return }
        self.reply = reply
        self.recognizer = recognizer
        transcript = ""
        SFSpeechRecognizer.requestAuthorization { status in
            AVAudioSession.sharedInstance().requestRecordPermission { granted in
                DispatchQueue.main.async {
                    guard status == .authorized, granted else { self.finish(cancel: true); return }
                    do { try self.listen(from: vc) } catch { self.finish(cancel: true) }
                }
            }
        }
    }

    private func listen(from vc: UIViewController) throws {
        guard reply != nil else { return }
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.record, mode: .measurement)
        try session.setActive(true)
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { throw CestaError.unavailable }
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.requiresOnDeviceRecognition = true
        request.shouldReportPartialResults = true
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in request.append(buffer) }
        installed = true
        engine.prepare()
        try engine.start()
        let sheet = UIAlertController(title: "Escuchando…", message: "Di el producto y la cantidad", preferredStyle: .alert)
        sheet.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in self.finish(cancel: true) })
        sheet.addAction(UIAlertAction(title: "Listo", style: .default) { _ in self.finish(cancel: false) })
        alert = sheet
        vc.present(sheet, animated: true)
        task = recognizer?.recognitionTask(with: request) { [weak self, weak sheet] result, error in
            DispatchQueue.main.async {
                guard let self = self, let sheet = sheet, self.alert === sheet else { return }
                if let result = result {
                    self.transcript = result.bestTranscription.formattedString
                    sheet.message = self.transcript
                }
                if result?.isFinal == true || error != nil { self.finish(cancel: false) }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self, weak sheet] in
            if let sheet = sheet, self?.alert === sheet { self?.finish(cancel: false) }
        }
    }

    func finish(cancel: Bool) {
        guard let completion = reply else { return }
        reply = nil
        alert?.dismiss(animated: true)
        alert = nil
        engine.stop()
        if installed { engine.inputNode.removeTap(onBus: 0); installed = false }
        task?.cancel()
        task = nil
        recognizer = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        if cancel || transcript.isEmpty { completion(nil, "Sin dictado") }
        else { completion(transcript, nil) }
    }
}
