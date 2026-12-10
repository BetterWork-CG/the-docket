import React from "react";
import { Form } from "semantic-ui-react";
import SettingsSection from "./SettingsSection";
import { useAppearance } from "../../../hooks/useAppearance.js";
import { setColorblindPreference, setThemePreference } from "../../../utils/themePreference.js";

const THEME_CHOICES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Match system" },
];

const AppearanceSection = () => {
  const appearance = useAppearance();
  return (
    <SettingsSection
      title="Appearance"
      description="Light, dark or match your system, plus color-blind-friendly colors. Saved on this computer."
      defaultOpen
    >
      <Form>
        <Form.Group grouped>
          <label htmlFor="appearance-theme-light">Theme</label>
          {THEME_CHOICES.map(({ value, label }) => (
            <Form.Radio
              key={value}
              id={`appearance-theme-${value}`}
              name="appearance-theme"
              label={label}
              value={value}
              checked={appearance.theme === value}
              onChange={() => setThemePreference(value)}
            />
          ))}
        </Form.Group>
        {appearance.theme === "system" ? (
          <p className="settings-appearance-note">
            Your system is set to {appearance.resolvedTheme}, so The Docket is using {appearance.resolvedTheme}.
          </p>
        ) : null}
        <Form.Checkbox
          toggle
          label="Color-blind-friendly colors"
          checked={appearance.colorblind}
          onChange={(_e, { checked }) => setColorblindPreference(Boolean(checked))}
        />
        <p className="settings-appearance-note">
          Swaps red and green for blue and vermillion, uses a single-hue scale for priorities
          (the P number still shows the exact value), and uses the Okabe-Ito palette in status charts.
          Works with light or dark.
        </p>
      </Form>
    </SettingsSection>
  );
};

export default AppearanceSection;
