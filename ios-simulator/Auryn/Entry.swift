import SwiftUI

struct Welcome: View {
    let goHome: () -> Void
    @EnvironmentObject private var store: Store
    @State private var email = ""
    @State private var password = ""
    @State private var confirmation = ""
    @State private var code = ""
    @State private var error: String?
    @State private var page: Module?
    private enum Field { case email, password, confirmation, code }
    @FocusState private var focus: Field?
    private var mode: EntryMode { store.entry }
    private var base: Bool { mode == .login || mode == .signup }
    private var address: String { email.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var heading: String {
        if store.signedIn { return "Your workspace" }
        switch mode {
        case .login: return "Welcome back"
        case .signup: return "Create your account"
        case .reset: return "Reset your password"
        case .verifyReset, .verifySignup: return "Check your email"
        case .newPassword: return "Choose a new password"
        }
    }

    var body: some View {
        GeometryReader { size in
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Brand(large: true)
                        Spacer()
                        if !store.signedIn && base {
                            Button { clear(); store.navigateEntry(.login); goHome() } label: {
                                Image(systemName:"xmark").font(.subheadline.bold())
                                    .frame(width:44,height:44).background(Paint.soft, in: Circle())
                            }.accessibilityLabel("Return home")
                        }
                    }
                    Text(heading).font(.system(.title, design: .rounded, weight: .bold)).fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                    if let message = error ?? store.issue {
                        Text(message).foregroundStyle(.red).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                    }
                    if store.signedIn {
                        if !store.busy {
                            Button("Try again") { Task { await store.refresh() } }.buttonStyle(SolidAction())
                            Button("Sign out") { Task { await store.leave() } }.frame(minHeight: 44)
                        }
                    } else {
                        if store.configured {
                            fields
                            if store.notice != nil { Caption(store.notice ?? "") }
                            Button(mode.primary, action: submit).buttonStyle(SolidAction())
                            if base { options } else { back }
                        } else { Caption("Only sample access is configured.") }
                        if base {
                            Divider()
                            Button { clear(); store.sample() } label: {
                                Label("Explore the demo", systemImage: "chart.pie")
                                    .frame(maxWidth: .infinity, minHeight: 44)
                            }.font(.subheadline.weight(.medium))
                        }
                    }
                    if store.busy {
                        ProgressView(store.signedIn ? "Loading workspace" : "Please wait")
                            .frame(maxWidth: .infinity)
                    }
                }
                .disabled(store.busy)
                .padding(18).frame(maxWidth: 440)
                .background(Paint.paper, in: RoundedRectangle(cornerRadius: 26))
                .overlay(RoundedRectangle(cornerRadius: 26).strokeBorder(Paint.hairline))
                .padding(.horizontal, 14).padding(.vertical, 14)
                .frame(maxWidth: .infinity, minHeight: size.size.height)
            }.scrollDismissesKeyboard(.interactively)
        }
        .background { PrismField().ignoresSafeArea() }
        .task { await store.providers() }
        .onChange(of: mode) { _, _ in clear() }
        .fullScreenCover(item: $page) { NativeDestination(module: $0) }
    }

    @ViewBuilder private var fields: some View {
        if base {
            Picker("Account", selection: Binding(get: { mode }, set: { store.navigateEntry($0) })) {
                Text("Sign in").tag(EntryMode.login)
                Text("Create account").tag(EntryMode.signup)
            }.pickerStyle(.segmented)
        } else if mode.isVerification {
            Caption("If eligible, you’ll receive an email. Enter its code, or press and hold the confirmation link, choose Copy Link and paste it below. Use the latest message only.")
        } else if mode == .reset {
            Caption("Enter your account email. You can finish the reset here.")
        }
        if mode != .newPassword {
            HStack(spacing: 10) {
                Image(systemName: "envelope").foregroundStyle(.secondary).frame(width: 22)
                TextField("Email address", text: $email).textContentType(mode == .login ? .username : .emailAddress)
                    .keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .focused($focus, equals: .email).submitLabel(mode == .reset ? .go : .next)
                    .onSubmit {
                        if mode == .reset { submit() } else { focus = mode.isVerification ? .code : .password }
                    }
            }.modifier(FieldFrame(active: focus == .email))
        }
        if mode.isVerification {
            SecureField("Code or copied link", text: $code).textContentType(.oneTimeCode)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .focused($focus, equals: .code).submitLabel(.go).onSubmit { submit() }
                .modifier(FieldFrame(active: focus == .code))
        } else if mode != .reset {
            HStack(spacing: 10) {
                Image(systemName: "lock").foregroundStyle(.secondary).frame(width: 22)
                SecureField(mode == .login ? "Password" : "At least 8 characters", text: $password)
                    .textContentType(mode == .login ? .password : .newPassword)
                    .focused($focus, equals: .password).submitLabel(mode == .login ? .go : .next)
                    .onSubmit { if mode == .login { submit() } else { focus = .confirmation } }
            }.modifier(FieldFrame(active: focus == .password))
            if mode != .login {
                SecureField("Confirm password", text: $confirmation).textContentType(.newPassword)
                    .focused($focus, equals: .confirmation).submitLabel(.go).onSubmit { submit() }
                    .modifier(FieldFrame(active: focus == .confirmation))
            }
        }
    }

    @ViewBuilder private var options: some View {
        HStack(spacing: 10) {
            Rectangle().fill(Paint.hairline).frame(height:1)
            Text("or continue with").foregroundStyle(.secondary).font(.footnote).fixedSize()
            Rectangle().fill(Paint.hairline).frame(height:1)
        }.padding(.vertical, 2)
        HStack(spacing: 10) {
            provider("Google", useX: false).disabled(!store.showGoogle)
            provider("X", useX: true).disabled(!store.showX)
        }
        if !store.showX || !store.showGoogle {
            Caption((!store.showX && !store.showGoogle ? "Social" : (!store.showX ? "X" : "Google")) + " sign-in is disabled by the service. You can use email.")
        }
        if mode == .login {
            ViewThatFits(in: .horizontal) {
                HStack { helpActions }
                VStack { helpActions }
            }.font(.subheadline.weight(.medium)).frame(maxWidth: .infinity)
        }
        HStack {
            Button("Terms") { page = Module("Terms", "/terms") }
            Spacer()
            Button("Privacy") { page = Module("Privacy", "/privacy") }
            Spacer()
            Button("Risk disclosure") { page = Module("Risk disclosure", "/risk") }
        }.font(.footnote).buttonStyle(EntryTextButton())
    }

    @ViewBuilder private var helpActions: some View {
        Button("Forgot password?") { store.navigateEntry(.reset) }.frame(minHeight: 44)
        Button("Resend confirmation") { sendAgain() }.frame(minHeight: 44)
    }

    private func provider(_ name: String, useX: Bool) -> some View {
        Button {
            clear()
            Task { await store.signIn(useX: useX) }
        } label: {
            HStack(spacing: 8) {
                Image("Provider" + name).renderingMode(useX ? .template : .original).resizable()
                    .scaledToFit().frame(width: 22, height: 22).accessibilityHidden(true)
                Text(name).font(.subheadline.weight(.semibold))
            }.foregroundStyle(.primary).frame(maxWidth: .infinity, minHeight: 48)
                .background(Paint.soft.opacity(0.50), in: RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Paint.hairline))
        }.buttonStyle(.plain).accessibilityLabel("Continue with " + name)
    }

    private var back: some View {
        HStack {
            Button("Back to sign in") { Task { await store.cancelEntry() } }
            Spacer()
            if mode.isVerification { Button("Send again") { sendAgain() } }
        }.buttonStyle(EntryTextButton()).font(.subheadline)
    }

    private func clear() {
        focus = nil
        error = nil
        password = ""
        confirmation = ""
        code = ""
    }

    private func sendAgain() {
        guard address.contains("@") else { error = "Enter your email address first."; focus = .email; return }
        clear()
        Task { await store.deliverEmail(address, resend: true) }
    }

    private func submit() {
        guard !store.busy else { return }
        if mode != .newPassword && !address.contains("@") {
            error = "Enter a valid email address."
            focus = .email
            return
        }
        if mode.isVerification && code.isEmpty { error = "Enter the email code or paste the link."; return }
        if mode == .login && password.isEmpty { error = "Enter your password."; focus = .password; return }
        if mode == .signup || mode == .newPassword {
            guard password.count >= 8 else { error = "Use at least 8 characters."; focus = .password; return }
            guard password == confirmation else { error = "Passwords don’t match."; focus = .confirmation; return }
        }
        let input = password
        let token = code.trimmingCharacters(in: .whitespacesAndNewlines)
        let target = mode
        let destination = address
        clear()
        Task {
            switch target {
            case .login: await store.signIn(email: destination, password: input)
            case .signup, .reset: await store.deliverEmail(destination, password: input)
            case .verifySignup, .verifyReset: await store.verify(email: destination, input: token)
            case .newPassword: await store.finishRecovery(input)
            }
        }
    }
}

private struct EntryTextButton: ButtonStyle {
    func makeBody(configuration: ButtonStyleConfiguration) -> some View {
        configuration.label.foregroundStyle(Paint.violet).frame(minHeight: 44)
            .opacity(configuration.isPressed ? 0.5 : 1)
    }
}

private struct FieldFrame: ViewModifier {
    var active: Bool
    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: 13)
        content.padding(.horizontal, 14).frame(minHeight: 50)
            .background(Paint.paper, in: shape)
            .overlay(shape.stroke(active ? Paint.violet : Color(uiColor: .separator), lineWidth: active ? 1.5 : 1))
    }
}

