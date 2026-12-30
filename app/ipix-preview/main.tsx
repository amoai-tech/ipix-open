import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../src/styles.css";

const root = document.getElementById("root");
if (
  root &&
  import.meta.env.DEV &&
  location.pathname === "/ipix-onboarding-preview"
) {
  void import("./preview").then(({ Preview }) => {
    createRoot(root).render(
      <StrictMode>
        <Preview />
      </StrictMode>,
    );
  });
}
