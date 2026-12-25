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

    static func recognize(_ message: JSONObject) throws -> Any {
        guard let encoded = message["image"] as? String, let data = Data(base64Encoded: encoded) else { throw CestaError.invalid }
        let handler = VNImageRequestHandler(data: data, options: [:])
        if message["op"] as? String == "scan" {
            let request = VNDetectBarcodesRequest()
            do {
                try handler.perform([request])
                let codes = (request.results ?? []).compactMap { result -> JSONObject? in
                    guard let code = result.payloadStringValue, !code.isEmpty else { return nil }
                    return ["value": code, "upce": result.symbology == .upce]
                }
                if !codes.isEmpty { return codes }
            } catch {
                // A QR may still be legible with Core Image when the Vision request fails.
            }
            guard let image = CIImage(data: data),
                  let detector = CIDetector(ofType: CIDetectorTypeQRCode,
                                            context: CIContext(options: [.useSoftwareRenderer: true]),
                                            options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])
            else { throw CestaError.unavailable }
            return detector.features(in: image).compactMap { feature -> JSONObject? in
                guard let code = (feature as? CIQRCodeFeature)?.messageString else { return nil }
                return ["value": code, "upce": false]
            }
        }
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

@available(iOS 16.0, *)
final class ProductScanner: UINavigationController, DataScannerViewControllerDelegate {
    private let scanner = DataScannerViewController(
        recognizedDataTypes: [.barcode()],
        recognizesMultipleItems: true,
        isHighlightingEnabled: true
    )
    private var completion: BridgeReply?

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
        reader.navigationItem.title = "Toca el código resaltado"
        reader.navigationItem.leftBarButtonItem = UIBarButtonItem(
            barButtonSystemItem: .cancel, target: controller, action: #selector(ProductScanner.cancelScan)
        )
        controller.setViewControllers([reader], animated: false)
        presenter.present(controller, animated: true) {
            do { try reader.startScanning() }
            catch { controller.finish(error: "Cámara no disponible") }
        }
    }

    func dataScanner(_ dataScanner: DataScannerViewController, didTapOn item: RecognizedItem) {
        guard case .barcode(let barcode) = item, let code = barcode.payloadStringValue else { return }
        finish(["value": code, "upce": barcode.observation.symbology == .upce])
    }

    func dataScanner(_ dataScanner: DataScannerViewController,
                     becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable) {
        finish(error: "Cámara no disponible")
    }

    @objc private func cancelScan() { finish() }

    private func finish(_ result: JSONObject? = nil, error: String? = nil) {
        guard let reply = completion else { return }
        completion = nil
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
