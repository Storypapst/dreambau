import React from "react";
import { createRoot } from "react-dom/client";
import { setActiveViewer } from "../../src/client/api";
import { EvidenceWorkspace } from "../../src/client/components/evidence-workspace";
import "../../src/client/styles.css";
setActiveViewer("demo");
createRoot(document.getElementById("root")!).render(
  <EvidenceWorkspace locale="de" project="orimo" onBack={() => {}} />,
);
