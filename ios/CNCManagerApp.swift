import SwiftUI
import UIKit
import WebKit

@main
struct CNCManagerApp: App {
    var body: some Scene {
        WindowGroup { ConnectionView() }
    }
}

private struct ConnectionView: View {
    @AppStorage("connections") private var saved = Data()
    @State private var preference = ConnectionPreference(mode: .offline, lan: "", remote: "")
    @State private var active: ActiveConnection?
    @State private var connecting = false
    @State private var error: String?
    @State private var webError: String?
    @State private var download: DownloadedFile?

    @State private var statusColor: Int?

    private var statusAppearance: (color: Color, scheme: ColorScheme)? {
        guard active != nil, webError == nil, let rgb = statusColor else { return nil }
        let r = Double((rgb >> 16) & 255) / 255
        let g = Double((rgb >> 8) & 255) / 255
        let b = Double(rgb & 255) / 255
        func linear(_ value: Double) -> Double {
            value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
        }
        let luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
        return (Color(.sRGB, red: r, green: g, blue: b), luminance < 0.179 ? .dark : .light)
    }

    var body: some View {
        Group {
            if let active {
                VStack(spacing: 0) {
                    if let webError {
                        ContentUnavailableView {
                            Label("无法打开台账", systemImage: "exclamationmark.triangle")
                        } description: {
                            Text(webError)
                        } actions: {
                            Button("重新连接") {
                                self.active = nil
                                self.webError = nil
                                Task { await connect() }
                            }
                            .buttonStyle(.borderedProminent)
                            Button("切换连接", action: switchConnection)
                        }
                    } else {
                        CNCWebView(connection: active, onSwitch: switchConnection, onStatusColor: { statusColor = $0 }, onError: { webError = $0 }, onDownload: { download = $0 })
                            .id(active.url)
                            .ignoresSafeArea(.container, edges: .bottom)
                    }
                }
            } else {
                setup
            }
        }
        .background(statusAppearance?.color ?? Color(uiColor: .systemBackground), ignoresSafeAreaEdges: .top)
        .preferredColorScheme(statusAppearance?.scheme)
        .sheet(item: $download, onDismiss: { download = nil }) { file in
            ShareFile(file: file)
        }
        .task {
            guard let previous = try? JSONDecoder().decode(ConnectionPreference.self, from: saved) else { return }
            preference = previous
            await connect()
        }
    }

    private func switchConnection() {
        active = nil
        webError = nil
        error = nil
    }

    private var setup: some View {
        GeometryReader { geometry in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 9) {
                        if let path = Bundle.main.path(forResource: "CNCIcon@3x", ofType: "png"),
                           let icon = UIImage(contentsOfFile: path) {
                            Image(uiImage: icon)
                                .resizable()
                                .frame(width: 28, height: 28)
                                .clipShape(RoundedRectangle(cornerRadius: 7))
                                .accessibilityHidden(true)
                        }
                        Text("CNC 台账").font(.headline)
                    }
                    Text("选择连接方式")
                        .font(.largeTitle.bold())
                        .accessibilityAddTraits(.isHeader)
                        .padding(.top, 22)
                        .padding(.bottom, 14)

                    VStack(spacing: 8) {
                        ForEach(ConnectionMode.allCases) { mode in
                            option(mode)
                        }
                    }

                    if preference.mode != .offline {
                        Text("服务器地址")
                            .font(.headline)
                            .padding(.top, 17)
                        TextField(preference.mode.placeholder, text: address)
                            .accessibilityLabel("服务器地址")
                            .textContentType(.URL)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .font(.body)
                            .padding(.horizontal, 12)
                            .frame(minHeight: 46)
                            .background(.background, in: RoundedRectangle(cornerRadius: 9))
                            .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(.secondary.opacity(0.4)))
                            .padding(.top, 6)
                            .onSubmit { Task { await connect() } }
                    }
                    if let error {
                        Text(error).font(.subheadline).foregroundStyle(.red).padding(.top, 10)
                    }
                    Spacer(minLength: 26)
                    Button {
                        Task { await connect() }
                    } label: {
                        Group {
                            if connecting {
                                ProgressView().tint(.white).accessibilityLabel("正在连接")
                            } else {
                                Text(preference.mode == .offline ? "打开本机台账" : "连接服务器")
                                    .fontWeight(.semibold)
                            }
                        }
                        .frame(maxWidth: .infinity, minHeight: 36)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color(red: 0.57, green: 0.27, blue: 0))
                }
                .frame(minHeight: max(0, geometry.size.height - 48), alignment: .topLeading)
                .padding(.horizontal, 22)
                .padding(.vertical, 24)
                .frame(maxWidth: 460)
                .frame(maxWidth: .infinity)
                .disabled(connecting)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .background(Color(uiColor: .systemGroupedBackground))
    }

    private var address: Binding<String> {
        preference.mode == .lan ? $preference.lan : $preference.remote
    }

    private func option(_ mode: ConnectionMode) -> some View {
        let selected = preference.mode == mode
        return Button {
            preference.mode = mode
            error = nil
        } label: {
            HStack(spacing: 14) {
                Image(systemName: selected ? "largecircle.fill.circle" : "circle")
                    .foregroundStyle(selected ? Color.blue : Color.secondary)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 3) {
                    Text(mode.title).font(.headline).foregroundStyle(.primary)
                    Text(mode.detail).font(.subheadline).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
            }
            .padding(14)
            .frame(minHeight: 70)
            .background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(selected ? Color.blue : Color.secondary.opacity(0.2)))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    @MainActor
    private func connect() async {
        guard !connecting else { return }
        statusColor = nil
        connecting = true
        error = nil
        defer { connecting = false }
        do {
            let selected = preference
            let url: URL
            if selected.mode == .offline {
                url = try await Task.detached(priority: .userInitiated) { try startLocalServer() }.value
            } else {
                url = try selected.mode.serverURL(selected.address)
            }
            let profile = ActiveConnection.profile(for: selected.mode, url: url)
            saved = try JSONEncoder().encode(selected)
            active = ActiveConnection(mode: selected.mode, url: url, profile: profile)
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private func startLocalServer() throws -> URL {
    let directory = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                 appropriateFor: nil, create: true)
        .appending(path: "CNCManager", directoryHint: .isDirectory)
    var message: UnsafeMutablePointer<CChar>?
    let port = directory.path.withCString { path in
        // cgo's generated declaration imports char* as mutable; Go only reads it.
        CNCStartLocal(UnsafeMutablePointer(mutating: path), &message)
    }
    defer { free(message) }
    guard port > 0, let url = URL(string: "http://127.0.0.1:\(port)/") else {
        throw ConnectionError(message: message.map { String(cString: $0) } ?? "无法启动本机台账。")
    }
    return url
}

private struct ActiveConnection {
    let mode: ConnectionMode
    let url: URL
    let profile: UUID

    static func profile(for mode: ConnectionMode, url: URL) -> UUID {
        let scheme = url.scheme?.lowercased() ?? ""
        let port = url.port ?? (scheme == "https" ? 443 : 80)
        let key = mode == .offline ? "webProfile.offline" : "webProfile.\(scheme).\(url.host?.lowercased() ?? "").\(port)"
        if let stored = UserDefaults.standard.string(forKey: key), let uuid = UUID(uuidString: stored) {
            return uuid
        }
        let uuid = UUID()
        UserDefaults.standard.set(uuid.uuidString, forKey: key)
        return uuid
    }
}

private struct CNCWebView: UIViewRepresentable {
    let connection: ActiveConnection
    let onSwitch: () -> Void
    let onStatusColor: (Int) -> Void
    let onError: (String) -> Void
    let onDownload: (DownloadedFile) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(view: self) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(context.coordinator, name: "statusBar")
        configuration.websiteDataStore = WKWebsiteDataStore(forIdentifier: connection.profile)
        if let resource = Bundle.main.url(forResource: "connection-controls", withExtension: "js"),
           let script = try? String(contentsOf: resource, encoding: .utf8) {
            let source = script.replacingOccurrences(of: "__CNC_MODE__", with: connection.mode.title)
            configuration.userContentController.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.navigationDelegate = context.coordinator
        web.allowsBackForwardNavigationGestures = true
        web.load(URLRequest(url: connection.url))
        return web
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        context.coordinator.view = self
    }

    static func dismantleUIView(_ web: WKWebView, coordinator: Coordinator) {
        web.configuration.userContentController.removeScriptMessageHandler(forName: "statusBar")
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler {
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == "statusBar", message.frameInfo.isMainFrame,
                  let url = message.frameInfo.request.url, sameOrigin(url, view.connection.url),
                  let rgb = message.body as? Int, (0...0xffffff).contains(rgb) else { return }
            view.onStatusColor(rgb)
        }

        var view: CNCWebView
        private var downloads: [ObjectIdentifier: URL] = [:]

        init(view: CNCWebView) { self.view = view }

        func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { return decisionHandler(.cancel) }
            if url.absoluteString == "cncmanager://switch" {
                decisionHandler(.cancel)
                if action.navigationType == .linkActivated, action.sourceFrame.isMainFrame,
                   let source = action.sourceFrame.request.url, sameOrigin(source, view.connection.url) {
                    view.onSwitch()
                }
                return
            }
            if action.shouldPerformDownload, sameOrigin(url, view.connection.url) || url.scheme == "blob" {
                return decisionHandler(.download)
            }
            guard sameOrigin(url, view.connection.url) else {
                decisionHandler(.cancel)
                if action.navigationType == .linkActivated, url.scheme == "https" {
                    UIApplication.shared.open(url)
                } else if action.targetFrame?.isMainFrame == true {
                    view.onError("服务器跳转到了其他地址，请检查连接设置。")
                }
                return
            }
            if action.targetFrame == nil {
                decisionHandler(.cancel)
                web.load(action.request)
                return
            }
            decisionHandler(.allow)
        }

        func webView(_ web: WKWebView, decidePolicyFor response: WKNavigationResponse,
                     decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            guard let url = response.response.url, sameOrigin(url, view.connection.url) else {
                decisionHandler(.cancel)
                if response.isForMainFrame {
                    view.onError("服务器跳转到了其他地址，请检查连接设置。")
                }
                return
            }
            let attachment = (response.response as? HTTPURLResponse)?
                .value(forHTTPHeaderField: "Content-Disposition")?
                .lowercased().hasPrefix("attachment") ?? false
            decisionHandler(attachment || !response.canShowMIMEType ? .download : .allow)
            if response.isForMainFrame, let http = response.response as? HTTPURLResponse, http.statusCode >= 400 {
                view.onError("服务器返回 HTTP \(http.statusCode)。")
            }
        }

        func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            report(error)
        }

        func webView(_ web: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            report(error)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            view.onError("页面已暂停，请重新连接。")
        }

        func webView(_ web: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
            download.delegate = self
        }

        func webView(_ web: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
            download.delegate = self
        }

        func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                      suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
            let directory = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
            let name = (suggestedFilename as NSString).lastPathComponent
            let destination = directory.appending(path: name.isEmpty || name == "." || name == ".." ? "download" : name)
            do {
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                downloads[ObjectIdentifier(download)] = destination
                completionHandler(destination)
            } catch {
                completionHandler(nil)
                report(error)
            }
        }

        func downloadDidFinish(_ download: WKDownload) {
            if let url = downloads.removeValue(forKey: ObjectIdentifier(download)) {
                view.onDownload(DownloadedFile(url: url))
            }
        }

        func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
            if let url = downloads.removeValue(forKey: ObjectIdentifier(download)) {
                try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
            }
            report(error)
        }

        private func report(_ error: Error) {
            let failure = error as NSError
            guard !(failure.domain == NSURLErrorDomain && failure.code == NSURLErrorCancelled),
                  !(failure.domain == "WebKitErrorDomain" && failure.code == 102) else { return }
            view.onError(error.localizedDescription)
        }
    }
}

private struct DownloadedFile: Identifiable {
    let url: URL
    var id: URL { url }
}

private struct ShareFile: UIViewControllerRepresentable {
    let file: DownloadedFile

    func makeUIViewController(context: Context) -> UIActivityViewController {
        let controller = UIActivityViewController(activityItems: [file.url], applicationActivities: nil)
        controller.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: file.url.deletingLastPathComponent())
        }
        return controller
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
