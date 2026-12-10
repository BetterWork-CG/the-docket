/** Hash-router links into Settings that open (and scroll to) one section. */
export const SETTINGS_SECTION_PARAM = "section";

export const SETTINGS_SECTIONS = Object.freeze({
  workWeekHeader: "work-week-header",
});

export const buildSettingsHref = (sectionId) => {
  const id = String(sectionId || "").trim();
  if (!id) return "/settings";
  const params = new URLSearchParams({ [SETTINGS_SECTION_PARAM]: id });
  return `/settings?${params.toString()}`;
};

export const getRequestedSettingsSection = (searchParams) =>
  String(searchParams?.get?.(SETTINGS_SECTION_PARAM) || "").trim();
