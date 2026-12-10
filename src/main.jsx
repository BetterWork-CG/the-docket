import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";

import "@fontsource-variable/inter";
import "./styles/tokens.css";
import "./styles/themes.css";
import "./index.css";
import router from "./AppRouter.jsx";
import { initAppearance } from "./utils/themePreference.js";

initAppearance();

ReactDOM.createRoot(document.getElementById("root")).render(
  <RouterProvider router={router} future={{ v7_startTransition: true }} />
);