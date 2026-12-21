import { createHash } from "node:crypto";
import { account, privateJson, failure, limit, HttpError } from "@/lib/server";
import { accessDb, requestAccess } from "@/lib/access-server";
import {
  deliveryCapabilities,
  validAppleToken,
  validWebSubscription,
} from "@/lib/alert-delivery";
import {
  defaults,
  parseSettings,
  validId,
  type Settings,
} from "@/lib/notification-settings";
import { online, verifiedMailbox } from "@/lib/notification-account";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function check(result: { error: unknown }) {
  if (result.error)
    throw new HttpError(
      "Alert settings could not be saved or loaded. Try again.",
      503,
    );
}
async function respond(request: Request, write: boolean) {
  try {
    const { user } = await account(request, { market: false });
    const id = user.id,
      db = accessDb(),
      mailbox = verifiedMailbox(user);
    const action = write ? await request.json().catch(() => null) : null;
    if (
      write &&
      (!action ||
        typeof action !== "object" ||
        Array.isArray(action) ||
        JSON.stringify(action).length > 6000)
    )
      throw new HttpError("Invalid alert settings.");
    if (write) await limit("notifications:" + id, 20);
    // Removal is always possible, even when the plan or device permissions change.
    if (action?.op === "remove") {
      if (!validId(action.id)) throw new HttpError("Check the device.");
      check(
        await db
          .from("auryn_notify_devices")
          .delete()
          .eq("user_id", id)
          .eq("id", action.id),
      );
    }
    const rights = await requestAccess(request, id);
    const canUse =
      online() &&
      rights.admitted &&
      !rights.preview &&
      !rights.sampleOnly &&
      rights.features.advanced;
    const ready = deliveryCapabilities();
    const capabilities = {
      automatic: canUse,
      portfolio: canUse && rights.features.portfolio,
      portfolioPreset: canUse && rights.features.portfolio === true,
      email: canUse && !!mailbox && ready.email,
      ios: canUse && ready.ios,
      web: canUse && ready.web,
      vapid: canUse && ready.web ? ready.vapid : "",
    };
    const readSettings = async () => {
      const prefs = await db
        .from("auryn_notify_settings")
        .select("settings,mailbox")
        .eq("user_id", id)
        .maybeSingle();
      check(prefs);
      const settings: Settings = parseSettings(prefs.data?.settings) ?? {
        ...defaults,
      };
      if (!mailbox || prefs.data?.mailbox !== mailbox) {
        settings.email = false;
        settings.portfolioBrief = false;
        delete settings.dailyEmailOnly;
      }
      return settings;
    };
    const current = async () => {
      const [settings, devices] = await Promise.all([
        readSettings(),
        db
          .from("auryn_notify_devices")
          .select("id,platform")
          .eq("user_id", id)
          .order("changed", { ascending: false }),
      ]);
      check(devices);
      return { settings, devices: devices.data ?? [], capabilities };
    };
    if (!write || action.op === "remove") return privateJson(await current());
    if (action.op === "settings") {
      const settings = parseSettings(action.settings);
      if (!settings) {
        if (
          action.settings?.portfolioBrief === true &&
          action.settings.email !== true
        )
          throw new HttpError("Enable email for the portfolio brief.");
        if (
          (action.settings?.holdingMoves === true ||
            action.settings?.portfolioBrief === true) &&
          action.settings.automatic !== true
        )
          throw new HttpError(
            "Enable automatic checks for portfolio notifications.",
          );
        throw new HttpError("Check the percentage, time zone and quiet hours.");
      }
      if (
        (settings.holdingMoves || settings.portfolioBrief) &&
        !capabilities.portfolio
      )
        throw new HttpError(
          "Portfolio notifications require automatic checks and portfolio access.",
          403,
        );
      // An expired plan must never prevent a user from opting out.
      if (!settings.email) {
        if (!canUse) settings.automatic = false;
        if (!rights.features.portfolio) settings.portfolioDrop = 0;
      }
      if (settings.automatic && !canUse)
        throw new HttpError(
          "Automatic monitoring is unavailable for this account.",
          403,
        );
      if (settings.email && !capabilities.email)
        throw new HttpError(
          "Email delivery requires a verified account and an available sender.",
          403,
        );
      if (settings.portfolioDrop && !rights.features.portfolio)
        throw new HttpError("Portfolio alerts require portfolio access.", 403);
      // A save from an earlier app can omit either opt-in. Preserve a prior
      // choice only while its prerequisites and verified recipient still match.
      // Explicit false always wins, and disabling automatic checks clears both.
      const legacyMoves = !Object.hasOwn(action.settings, "holdingMoves");
      const legacyBrief =
        !Object.hasOwn(action.settings, "portfolioBrief") && settings.email;
      const preserveRestriction =
        settings.email && !Object.hasOwn(action.settings, "dailyEmailOnly");
      const preservePushLimit =
        settings.automatic &&
        capabilities.portfolio &&
        !Object.hasOwn(action.settings, "dailyMovePush") &&
        (legacyMoves || settings.holdingMoves);
      const inheritPortfolio =
        settings.automatic &&
        capabilities.portfolio &&
        (legacyMoves || legacyBrief);
      const prior =
        preservePushLimit || preserveRestriction || inheritPortfolio
          ? await readSettings()
          : null;
      if (prior && inheritPortfolio) {
        if (legacyMoves) settings.holdingMoves = prior.holdingMoves;
        if (legacyBrief) settings.portfolioBrief = prior.portfolioBrief;
      }
      if (preservePushLimit && prior?.dailyMovePush && settings.holdingMoves)
        settings.dailyMovePush = true;
      if (preserveRestriction && prior?.dailyEmailOnly) {
        if (settings.portfolioBrief) settings.dailyEmailOnly = true;
        else settings.email = false;
      }
      check(
        await db.from("auryn_notify_settings").upsert(
          {
            user_id: id,
            settings,
            mailbox: settings.email ? mailbox : null,
            changed: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        ),
      );
      if (!settings.email)
        check(
          await db
            .from("auryn_notify_queue")
            .delete()
            .eq("user_id", id)
            .eq("channel", "email")
            .eq("status", "waiting"),
        );
    } else if (action.op === "register") {
      if (!validId(action.id)) throw new HttpError("Invalid device.");
      const { platform, token, environment, subscription } = action;
      let target;
      let identity;
      if (
        platform === "ios" &&
        capabilities.ios &&
        validAppleToken(token) &&
        ["production", "sandbox"].includes(environment)
      ) {
        target = { channel: "ios", token: token.toLowerCase(), environment };
        identity = "ios:" + environment + ":" + target.token;
      } else if (
        platform === "web" &&
        capabilities.web &&
        validWebSubscription(subscription)
      ) {
        const {
          endpoint,
          keys: { p256dh, auth },
        } = subscription;
        target = {
          channel: "web",
          subscription: { endpoint, keys: { p256dh, auth } },
        };
        identity = "web:" + endpoint;
      } else
        throw new HttpError(
          "Push is unavailable or this device registration has expired.",
        );
      const result = await db.rpc("auryn_attach_device", {
        p_user: id,
        p_id: action.id,
        p_platform: platform,
        p_target: target,
        p_fingerprint: createHash("sha256").update(identity).digest("hex"),
      });
      check(result);
      if (!result.data)
        throw new HttpError(
          "Remove an older device before adding another one.",
          409,
        );
    } else if (action.op === "test") {
      const channel = action.channel;
      if (channel !== "email" && channel !== "ios" && channel !== "web")
        throw new HttpError("Choose a channel.");
      const state = await current();
      const allowed =
        channel === "email"
          ? capabilities.email && state.settings.email
          : capabilities[channel as "ios" | "web"] &&
            validId(action.id) &&
            state.devices.some(
              (d) => d.id === action.id.toLowerCase() && d.platform === channel,
            );
      if (!allowed) throw new HttpError("Enable this channel first.", 403);
      await limit("alert-test:" + id, 3, 3600000);
      check(
        await db.from("auryn_notify_queue").insert({
          user_id: id,
          channel,
          device_id: channel === "email" ? null : action.id,
          title: "Test notification",
          detail: "AURYN notifications are working.",
        }),
      );
      return privateJson({ queued: true });
    } else throw new HttpError("Unknown notification action.");
    return privateJson(await current());
  } catch (e) {
    return failure(e);
  }
}
export function GET(request: Request) {
  return respond(request, false);
}
export function POST(request: Request) {
  return respond(request, true);
}
