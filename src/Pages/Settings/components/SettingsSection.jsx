import React from "react";
import "./settingsSection.css";

const SettingsSection = ({ id, title, description, children, defaultOpen = false, focused = false }) => {
  const [open, setOpen] = React.useState(defaultOpen || focused);
  const sectionRef = React.useRef(null);

  // Opened from a deep link (e.g. Task Management → Header options → Edit):
  // expand and bring the section into view.
  React.useEffect(() => {
    if (!focused) return;
    setOpen(true);
    sectionRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [focused]);

  return (
    <div
      id={id ? `settings-${id}` : undefined}
      ref={sectionRef}
      className={`settings-section-collapsible${focused ? " is-focused" : ""}`}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`settings-section-toggle${open ? " is-open" : ""}`}
      >
        <span>
          <span className="settings-section-title">{title}</span>
          {!open && description ? (
            <span className="settings-section-description">{description}</span>
          ) : null}
        </span>
        <span className={`settings-section-chevron${open ? " is-open" : ""}`}>›</span>
      </button>
      {open ? (
        <div className="settings-section-body">
          {children}
        </div>
      ) : null}
    </div>
  );
};

export default SettingsSection;
