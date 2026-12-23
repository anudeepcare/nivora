import SwiftUI

struct Welcome: View {
    let goHome: () -> Void
    @EnvironmentObject private var store: Store
    @EnvironmentObject private var gate: AppGate
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.scenePhase) private var phase
    @State private var showingPassword = false
    @State private var showDevice = false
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
        if store.signedIn { return store.busy ? "Opening workspace" : "Workspace unavailable" }
        switch mode {
        case .login: return "Welcome back"
        case .signup: return "Create account"
        case .reset: return "Reset your password"
        case .verifyReset, .verifySignup: return "Check your email"
        case .newPassword: return "Choose a new password"
        }
    }

    var body: some View {
        GeometryReader { proxy in
            let roomy = proxy.size.height > 715 && type <= .xLarge
            if store.signedIn && store.busy {
                VStack(spacing:16) {
                    Image("Mark").resizable().scaledToFit().frame(width:64,height:64)
                    Text("Opening your workspace").font(.headline)
                    ProgressView()
                }.multilineTextAlignment(.center).frame(width:proxy.size.width,height:proxy.size.height,alignment:.center)
            } else {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    header
                    Spacer(minLength: roomy ? 16 : 8)
                    form
                    Spacer(minLength: roomy ? 16 : 8)
                    if !store.signedIn { support }
                }
                .disabled(store.busy || gate.prompting)
                .frame(maxWidth: 460)
                .padding(.horizontal, proxy.size.width < 360 ? 17 : 24)
                .padding(.top, 8).padding(.bottom, 12)
                .frame(maxWidth: .infinity, minHeight: proxy.size.height)
            }
            .id(mode)
            .scrollBounceBehavior(.basedOnSize)
            .scrollDismissesKeyboard(.interactively)
            }
        }
        .background { ArrivalBackground() }
        .task { gate.updateMethod(); await store.providers() }
        .onChange(of: phase) { _, next in if next != .active { showingPassword = false } }
        .onChange(of: mode) { _, _ in clear(); showDevice = false }
        .sheet(isPresented: $showDevice) {
            EntryPreferences().presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible).interactiveDismissDisabled(gate.prompting)
        }
        .fullScreenCover(item: $page) { NativeDestination(module: $0) }
    }

    private var header: some View {
        HStack(spacing: 8) {
            if store.signedIn {
                Brand()
            } else {
                if base {
                    Button { clear(); store.navigateEntry(.login); goHome() } label: { backGlyph }
                        .accessibilityLabel("Return home").accessibilityIdentifier("entry.home")
                } else {
                    Button { clear(); Task { await store.cancelEntry() } } label: { backGlyph }
                        .accessibilityLabel("Back to sign in").accessibilityIdentifier("entry.back")
                }
                Text("AURYN").font(.subheadline.bold()).tracking(2).accessibilityIdentifier("entry.brand")
                Spacer(minLength: 0)
                if base && store.configured {
                    Button(mode == .login ? "Create account" : "Sign in") {
                        store.navigateEntry(mode == .login ? .signup : .login)
                    }.font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet)
                        .multilineTextAlignment(.trailing).fixedSize(horizontal: false, vertical: true)
                        .frame(minHeight: 44)
                        .accessibilityIdentifier("entry.switch")
                }
            }
        }
    }

    private var backGlyph: some View {
        Image(systemName: "chevron.backward").font(.title3.weight(.medium)).foregroundStyle(Paint.ink)
            .frame(width: 44, height: 44, alignment: .leading).contentShape(Rectangle())
    }

    private var introduction: some View {
        VStack(spacing:8) {
            Image("Mark").resizable().scaledToFit().frame(width:48,height:48).accessibilityHidden(true)
            Text(heading).font(.system(.title,design:.rounded,weight:.bold))
                .foregroundStyle(Paint.ink).accessibilityAddTraits(.isHeader).accessibilityIdentifier("entry.heading")
            if base && !store.signedIn {
                Text(mode == .login ? "Sign in to AURYN" : "Track your holdings and save your research.")
                    .font(.subheadline).foregroundStyle(Paint.muted)
            }
        }.multilineTextAlignment(.center).frame(maxWidth:.infinity).padding(.bottom,6)
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 14) {
            introduction
            if store.signedIn {
                workspaceActions
            } else if store.configured {
                VStack(alignment: .leading, spacing: 10) {
                    fields
                    if base { preferences }
                }
                .padding(.horizontal, 18).padding(.top, 18).padding(.bottom, base ? 8 : 18)
                .aurynSurface(cornerRadius: 22)
                if let notice = store.notice { Caption(notice) }
                feedback
                submitButton
                if base { alternatives }
                if mode.isVerification {
                    Button("Send again") { sendAgain() }
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
            } else {
                Caption("Only sample access is configured.")
                Button("Explore the demo") { clear(); store.sample() }.buttonStyle(ArrivalAction())
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private var feedback: some View {
        if let message = error ?? store.issue {
            Label(message, systemImage: "exclamationmark.circle")
                .foregroundStyle(Paint.loss).font(.subheadline)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("entry.feedback")
        }
    }

    @ViewBuilder private var workspaceActions: some View {
        if store.busy {
            WaitingLine("Checking account access", immediate: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            Text(store.issue?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false ? (store.issue ?? "") : "Your saved research couldn’t load. Check your connection and try again.")
                .foregroundStyle(Paint.muted).font(.body)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("entry.feedback")
            Button("Try again") { Task { await store.refresh() } }.buttonStyle(ArrivalAction())
                .accessibilityIdentifier("entry.retry")
            Button("Sign out") { Task { await store.leave() } }.frame(maxWidth: .infinity, minHeight: 44)
        }
    }

    private var busyLabel: String {
        switch mode {
        case .login: return "Signing in"
        case .signup: return "Creating account"
        case .reset: return "Sending email"
        case .verifyReset, .verifySignup: return "Checking email"
        case .newPassword: return "Saving password"
        }
    }

    private var submitButton: some View {
        Button(action: submit) {
            ZStack {
                Text(mode.primary).opacity(store.busy ? 0 : 1)
                if store.busy {
                    WaitingLine(busyLabel, white: true, immediate: true)
                }
            }
        }.buttonStyle(ArrivalAction())
            .accessibilityLabel(store.busy ? busyLabel : mode.primary)
            .accessibilityIdentifier("entry.primary")
    }

    @ViewBuilder private var fields: some View {
        if mode.isVerification {
            Caption("Enter the code from your latest email, or copy its confirmation link and paste it here.")
        } else if mode == .reset {
            Caption("We’ll email you a link to reset your password.")
        }
        if mode != .newPassword {
            VStack(alignment: .leading, spacing: 0) {
                fieldTitle("Email")
                TextField("you@example.com", text: $email)
                    .textContentType(mode == .login ? .username : .emailAddress)
                    .keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .focused($focus, equals: .email).submitLabel(mode == .reset ? .go : .next)
                    .accessibilityLabel("Email address").accessibilityIdentifier("entry.email")
                    .onSubmit {
                        if mode == .reset { submit() } else { focus = mode.isVerification ? .code : .password }
                    }.modifier(EntryRule(active: focus == .email))
            }
        }
        if mode.isVerification {
            VStack(alignment: .leading, spacing: 0) {
                fieldTitle("Confirmation")
                SecureField("Code or copied link", text: $code).textContentType(.oneTimeCode)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                    .focused($focus, equals: .code).submitLabel(.go).onSubmit { submit() }
                    .accessibilityIdentifier("entry.code")
                    .modifier(EntryRule(active: focus == .code))
            }
        } else if mode != .reset {
            passwordField
            if mode != .login {
                VStack(alignment: .leading, spacing: 0) {
                    fieldTitle("Confirm password")
                    SecureField("Repeat your password", text: $confirmation).textContentType(.newPassword)
                        .focused($focus, equals: .confirmation).submitLabel(.go).onSubmit { submit() }
                        .accessibilityLabel("Confirm password").accessibilityIdentifier("entry.confirm")
                        .modifier(EntryRule(active: focus == .confirmation))
                }
            }
        }
    }

    private func fieldTitle(_ name: String) -> some View {
        Text(name).font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink)
            .fixedSize(horizontal: false, vertical: true).accessibilityHidden(true)
    }

    private var passwordField: some View {
        VStack(alignment: .leading, spacing: 0) {
            let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
                                                  : AnyLayout(HStackLayout(spacing: 8))
            layout {
                fieldTitle("Password")
                if mode == .login {
                    if type <= .xLarge { Spacer() }
                    Button("Forgot?") { store.navigateEntry(.reset) }
                        .font(.subheadline).frame(minHeight: 44)
                        .accessibilityLabel("Forgot password?").accessibilityIdentifier("entry.forgot")
                }
            }
            HStack(spacing: 5) {
                passwordInput
                Button {
                    showingPassword.toggle()
                    focus = .password
                } label: {
                    Image(systemName: showingPassword ? "eye.slash" : "eye").foregroundStyle(Paint.muted)
                        .frame(width: 44, height: 44, alignment: .trailing).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel(showingPassword ? "Hide password" : "Show password")
            }.modifier(EntryRule(active: focus == .password))
            if type.isAccessibilitySize && mode != .login { Caption("Use at least 8 characters.") }
        }
    }

    private var passwordInput: some View {
        let hint = mode == .login ? "Enter your password" : "At least 8 characters"
        return Group {
            if showingPassword {
                TextField(hint, text: $password).textInputAutocapitalization(.never).autocorrectionDisabled()
            } else {
                SecureField(hint, text: $password)
            }
        }.textContentType(mode == .login ? .password : .newPassword)
            .accessibilityLabel("Password").accessibilityIdentifier("entry.password")
            .focused($focus, equals: .password).submitLabel(mode == .login ? .go : .next)
            .onSubmit { if mode == .login { submit() } else { focus = .confirmation } }
    }

    private var securityLabel: String {
        let name = gate.method == .passcode ? "app lock" : gate.method.rawValue
        if !store.rememberMe && !gate.enabled { return "Remember me & " + name }
        if store.rememberMe && gate.enabled { return "Remembered · " + name + " on" }
        if gate.enabled { return name + " on" }
        return "Remember me on"
    }

    private var preferences: some View {
        Button {
            focus = nil
            showingPassword = false
            showDevice = true
        } label: {
            HStack(spacing: 9) {
                Image(systemName: gate.enabled ? gate.method.icon : "lock.shield").accessibilityHidden(true)
                Text(securityLabel).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 2)
                if gate.enabled && store.rememberMe {
                    Image(systemName: "checkmark").foregroundStyle(Paint.green).accessibilityHidden(true)
                }
                Image(systemName: "chevron.right").font(.caption).accessibilityHidden(true)
            }.font(.subheadline).foregroundStyle(Paint.muted)
                .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityIdentifier("entry.device")
        .accessibilityLabel("Sign-in settings for this device")
        .accessibilityValue((store.rememberMe ? "Remember on" : "Remember off") + (gate.enabled ? ", app lock on" : ", app lock off"))
    }

    @ViewBuilder private var alternatives: some View {
        if store.showGoogle || store.showX {
            let layout = type > .xLarge ? AnyLayout(VStackLayout(spacing: 12)) : AnyLayout(HStackLayout(spacing: 12))
            layout {
                if store.showGoogle { provider("Google", useX: false) }
                if store.showX { provider("X", useX: true) }
            }
        }
    }

    private func provider(_ name: String, useX: Bool) -> some View {
        Button {
            clear()
            Task { await store.signIn(useX: useX) }
        } label: {
            HStack(spacing: 8) {
                Image("Provider" + name).renderingMode(useX ? .template : .original)
                    .resizable().scaledToFit().frame(width: 21, height: 21).accessibilityHidden(true)
                Text("Use " + name).font(.subheadline.weight(.medium))
            }.foregroundStyle(Paint.ink).frame(maxWidth: .infinity, minHeight: 50)
                .aurynSurface(cornerRadius: 16)
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityLabel("Continue with " + name)
    }

    private var support: some View {
        Menu {
            if mode == .login && store.configured {
                Button("Resend confirmation") { sendAgain() }
                Divider()
            }
            EntryHelpLinks(page: $page)
        } label: {
            Label("Help & legal", systemImage: "questionmark.circle").font(.footnote).foregroundStyle(Paint.muted)
                .frame(minHeight: 44).contentShape(Rectangle())
        }.frame(maxWidth: .infinity)
    }

    private func clear() {
        focus = nil
        error = nil
        showingPassword = false
        password = ""
        confirmation = ""
        code = ""
    }

    private func sendAgain() {
        guard address.contains("@") else { error = "Enter your email address first."; focus = .email; return }
        let destination = address
        clear()
        Task { await store.deliverEmail(destination, resend: true) }
    }

    private func submit() {
        guard !store.busy, !gate.prompting else { return }
        if mode != .newPassword && !address.contains("@") {
            error = "Enter a valid email address."
            focus = .email
            return
        }
        if mode.isVerification && code.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { error = "Enter the email code or paste the link."; return }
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


private struct EntryRule: ViewModifier {
    let active: Bool
    func body(content: Content) -> some View {
        content.font(.body).foregroundStyle(Paint.ink)
            .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
            .overlay(alignment: .bottom) {
                Rectangle().fill(active ? Paint.violet : Paint.hairline)
                    .frame(height: active ? 1.5 : 1).allowsHitTesting(false)
            }
    }
}

private struct EntryPreferences: View {
    @EnvironmentObject private var store: Store
    @EnvironmentObject private var gate: AppGate
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 9) {
                    HStack(spacing: 12) {
                        Button {
                            store.rememberMe.toggle()
                        } label: {
                            Text("Remember me").frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityHidden(true)
                        Toggle("Remember me", isOn: $store.rememberMe)
                            .labelsHidden().toggleStyle(.switch).fixedSize()
                            .tint(Paint.violet).frame(minHeight: 44)
                            .accessibilityLabel("Remember me")
                            .accessibilityIdentifier("entry.remember")
                    }.font(.subheadline)
                    Caption("Save your session in Keychain on this device. Turn this off to sign in each time the app opens.")
                    Divider().padding(.vertical, 6)
                    LockSettings(compact: true, canEnable: store.rememberMe)
                    if !gate.enabled && gate.error == nil {
                        Caption(store.rememberMe ? "Verify your identity when returning to the saved session." : "Turn on Remember me first to unlock a saved session.")
                    }
                }
                .disabled(gate.prompting).padding(24).frame(maxWidth: 480)
            }
            .background { ArrivalBackground() }
            .navigationTitle("On this device").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }.disabled(gate.prompting).accessibilityIdentifier("entry.done")
                }
            }
        }
    }
}
