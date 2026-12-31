import assert from "node:assert/strict";
import { test } from "node:test";
import { isAlertEnabled, readSettings } from "./settings.js";

test("nothing saved gives the defaults: every alert on, beeps at 100%, 100% zoom", () => {
  const settings = readSettings(null);
  assert.equal(settings.alertVolume, 100);
  assert.equal(settings.boxZoom, 100);
  assert.equal(settings.uiZoom, 100);
  assert.equal(settings.autoLive, true);
  assert.equal(isAlertEnabled(settings, "audio-phase-mismatch"), true);
  assert.equal(isAlertEnabled(settings, "video-frozen"), true);
});

test("a saved alert switch turns only that alert off", () => {
  const settings = readSettings({ alertAudioSilent: false });
  assert.equal(isAlertEnabled(settings, "audio-silent"), false);
  assert.equal(isAlertEnabled(settings, "audio-dropouts"), true);
});

test("saved values out of range are brought into range", () => {
  const settings = readSettings({
    boxZoom: 5000,
    alertVolume: -20,
    rotationTime: 0,
  });
  assert.equal(settings.boxZoom, 1000);
  assert.equal(settings.alertVolume, 0);
  assert.equal(settings.rotationTime, 1);
});

test("a UI zoom the menu does not offer falls back to 100%", () => {
  assert.equal(readSettings({ uiZoom: 133 }).uiZoom, 100);
  assert.equal(readSettings({ uiZoom: 125 }).uiZoom, 125);
});

test("the accent is neutral unless a colour the menu offers was saved", () => {
  assert.equal(readSettings(null).accentTheme, "neutral");
  assert.equal(
    readSettings({ accentTheme: "wisteria" }).accentTheme,
    "wisteria",
  );
  assert.equal(readSettings({ accentTheme: "beige" }).accentTheme, "neutral");
});

test("saved values of the wrong type fall back to their defaults", () => {
  const settings = readSettings({
    alertSound: "yes",
    boxZoom: "200",
    jwServerHost: 42,
    alertAudioClipping: null,
  });
  assert.equal(settings.alertSound, true);
  assert.equal(settings.boxZoom, 100);
  assert.equal(settings.jwServerHost, "https://your.website.com/Player/Index/");
  assert.equal(isAlertEnabled(settings, "audio-clipping"), true);
});

test("audio meters stay on whatever was saved", () => {
  assert.equal(readSettings({ audioLevels: false }).audioLevels, true);
});
