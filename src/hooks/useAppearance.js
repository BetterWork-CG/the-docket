import React from "react";
import { getAppearance, subscribeAppearance } from "../utils/themePreference.js";

export const useAppearance = () => React.useSyncExternalStore(subscribeAppearance, getAppearance);
