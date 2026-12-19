# AURYN simulator checks

This isolated Xcode project uses fictional records. The service address and application key are removed. It is intended for automated UI testing only. Never merge this copy into production.

The test workflow builds the app and then installs a separate fixture build on temporary iPhone and iPad simulators. Each device runs navigation tests and collects screens in portrait and landscape. Sign-in with a real identity, biometric hardware, live data and subscription purchases require separate checks.
