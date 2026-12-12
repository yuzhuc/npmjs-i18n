/**
 * JSON dictionaries keep key checking; placeholder checking needs .ts + as const.
 * TS widens JSON strings to string, so ValuesFor falls back to the loose Values.
 */
import { defineI18n } from "../dist/esm/core.js"
import en from "./dict.en.json" with { type: "json" }
import zh from "./dict.zh.json" with { type: "json" }

const i18n = defineI18n({
  locales: ["en", "zh"] as const,
  defaultLocale: "en",
  messages: { en, zh },
})

const t = i18n.createTranslator("en")
t("home.title")
t("greeting", { name: "Ada" })
// @ts-expect-error - a typo in the key must not type-check
t("home.nope")

// No error below: with JSON the message type is string, so values stay loose.
// (With .ts + as const these two would fail: missing values, unknown name.)
t("greeting")
t("greeting", { wrong: "x" })
