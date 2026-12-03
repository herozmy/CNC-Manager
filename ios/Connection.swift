import Foundation

enum ConnectionMode: String, Codable, CaseIterable, Identifiable {
    case offline, lan, remote

    var id: Self { self }

    var title: String {
        switch self {
        case .offline: "本机离线"
        case .lan: "局域网"
        case .remote: "远程 HTTPS"
        }
    }

    var detail: String {
        switch self {
        case .offline: "图纸和加工记录保存在这台 iPhone"
        case .lan: "连接同一网络内的 CNC 台账服务器"
        case .remote: "通过 HTTPS 地址连接服务器"
        }
    }

    var placeholder: String {
        self == .lan ? "http://192.168.1.10:8080" : "https://cnc.example.com"
    }

    func serverURL(_ input: String) throws -> URL {
        let address = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let components = URLComponents(string: address),
              let scheme = components.scheme?.lowercased(),
              let host = components.host?.lowercased(), !host.isEmpty,
              components.user == nil, components.password == nil,
              components.query == nil, components.fragment == nil,
              components.percentEncodedPath == "" || components.percentEncodedPath == "/",
              components.port.map({ (1...65535).contains($0) }) ?? true,
              let url = components.url else {
            throw ConnectionError(message: "请输入服务器根地址，可包含端口。")
        }

        if self == .remote, scheme == "https" { return url }
        if self == .lan, scheme == "http", Self.isLocalHost(host) { return url }
        throw ConnectionError(message: self == .lan
            ? "请输入以 http:// 开头的局域网 IP 地址或 .local 地址。"
            : "请输入以 https:// 开头的服务器地址。")
    }

    private static func isLocalHost(_ host: String) -> Bool {
        if host.hasSuffix(".local") { return true }
        let octets = host.split(separator: ".").compactMap { UInt8($0) }
        guard octets.count == 4, host.split(separator: ".", omittingEmptySubsequences: false).count == 4,
              octets.map(String.init).joined(separator: ".") == host else { return false }
        let first = octets[0]
        let second = octets[1]
        return first == 10 || (first == 192 && second == 168)
            || (first == 172 && (16...31).contains(second))
            || (first == 169 && second == 254)
    }
}

struct ConnectionError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

struct ConnectionPreference: Codable {
    var mode: ConnectionMode
    var lan: String
    var remote: String

    var address: String {
        switch mode {
        case .offline: ""
        case .lan: lan
        case .remote: remote
        }
    }
}

func sameOrigin(_ lhs: URL, _ rhs: URL) -> Bool {
    func port(_ url: URL) -> Int {
        url.port ?? (url.scheme?.lowercased() == "https" ? 443 : 80)
    }
    return lhs.scheme?.lowercased() == rhs.scheme?.lowercased()
        && lhs.host?.lowercased() == rhs.host?.lowercased() && port(lhs) == port(rhs)
}
