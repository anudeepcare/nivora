// Only the standard encrypted request builder is used. AURYN controls transport.
declare module "web-push" {
  const webpush: {
    generateRequestDetails(
      subscription: {
        endpoint: string;
        keys: { p256dh: string; auth: string };
      },
      payload: string,
      options: {
        TTL: number;
        contentEncoding: "aes128gcm";
        vapidDetails: {
          subject: string;
          publicKey: string;
          privateKey: string;
        };
      },
    ): {
      endpoint: string;
      headers: Record<string, string | number>;
      body: Buffer;
    };
  };
  export default webpush;
}
