import { describe, expect, it } from "vitest";
import {
  DEFAULT_ENVIRONMENT_SETTINGS,
  ENVIRONMENT_MOOD_PRESETS,
  kelvinToSunHex,
  resolveAtmosphereFromEnvironment,
} from "./environmentConfig";

describe("resolveAtmosphereFromEnvironment stars and moon", () => {
  it("computes normalized moonDir, starSize, and high star density for moonlit night presets", () => {
    const moonlit = ENVIRONMENT_MOOD_PRESETS.moonlit.defaults;
    const atmo = resolveAtmosphereFromEnvironment({
      ...DEFAULT_ENVIRONMENT_SETTINGS,
      mood: "moonlit",
      ...moonlit,
      starSize: 1.8,
    });
    expect(atmo.starDensity).toBeGreaterThan(0.9);
    expect(atmo.starSize).toBeCloseTo(1.8, 2);
    expect(atmo.moonPhase).toBeCloseTo(0.5, 2);
    expect(atmo.moonSize).toBeGreaterThan(1.0);
    expect(atmo.moonDir.length()).toBeCloseTo(1.0, 4);
    expect(atmo.moonDir.y).toBeGreaterThan(0);
  });

  it("supports lowering sunElevation below the horizon and attenuates sunIntensity", () => {
    const day = resolveAtmosphereFromEnvironment({
      ...DEFAULT_ENVIRONMENT_SETTINGS,
      sunElevation: 45,
      moonElevation: 40,
    });
    const night = resolveAtmosphereFromEnvironment({
      ...DEFAULT_ENVIRONMENT_SETTINGS,
      sunElevation: -10,
      moonElevation: -6,
    });
    expect(day.sunDir.y).toBeGreaterThan(0.5);
    expect(night.sunDir.y).toBeLessThan(0);
    expect(night.moonDir.y).toBeLessThan(0);
    expect(night.sunIntensity).toBeLessThan(day.sunIntensity * 0.2);
  });

  it("attenuates visible star density under overcast or heavy-rain weather", () => {
    const clearNight = resolveAtmosphereFromEnvironment({
      ...DEFAULT_ENVIRONMENT_SETTINGS,
      mood: "moonlit",
      starDensity: 1.0,
      weather: "clear",
    });
    const stormyNight = resolveAtmosphereFromEnvironment({
      ...DEFAULT_ENVIRONMENT_SETTINGS,
      mood: "moonlit",
      starDensity: 1.0,
      weather: "heavy-rain",
    });
    expect(stormyNight.starDensity).toBeLessThan(clearNight.starDensity);
  });

  it("supports sunSize scaling and Kelvin sun color temperature conversion", () => {
    const atmo = resolveAtmosphereFromEnvironment({
      ...DEFAULT_ENVIRONMENT_SETTINGS,
      sunSize: 2.1,
      sunColorTemp: 2800,
      sunColor: kelvinToSunHex(2800),
    });
    expect(atmo.sunSize).toBeCloseTo(2.1, 2);
    const warm = kelvinToSunHex(2800);
    const cool = kelvinToSunHex(9000);
    expect(parseInt(warm.slice(1, 3), 16)).toBeGreaterThan(parseInt(warm.slice(5, 7), 16));
    expect(parseInt(cool.slice(5, 7), 16)).toBeGreaterThan(parseInt(cool.slice(1, 3), 16));
  });

  it("enforces mutually exclusive sunVisible and moonVisible flags", () => {
    const sunOnly = resolveAtmosphereFromEnvironment({
      ...DEFAULT_ENVIRONMENT_SETTINGS,
      sunEnabled: true,
      moonEnabled: false,
    });
    expect(sunOnly.sunVisible).toBe(true);
    expect(sunOnly.moonVisible).toBe(false);
    expect(sunOnly.moonLightIntensity).toBe(0);

    const moonOnly = resolveAtmosphereFromEnvironment({
      ...DEFAULT_ENVIRONMENT_SETTINGS,
      sunEnabled: false,
      moonEnabled: true,
    });
    expect(moonOnly.sunVisible).toBe(false);
    expect(moonOnly.moonVisible).toBe(true);
    expect(moonOnly.sunIntensity).toBe(0);
  });
});
