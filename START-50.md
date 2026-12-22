# AURYN R50

Deploy the R50 web API to www.auryninvest.com before installing the iPhone update. Both live apps use that one notification service with the existing scheduler. No extra database migration or preview secrets.
Enable Push Notifications for both Apple App IDs and confirm the existing APNs key covers both. See TEST-ALERTS.md. Each installation needs its own permission and registration. Enabling both on one phone can produce one alert per app.
Automated registration and APNs routing tests use simulated provider responses. Device delivery is unverified.
