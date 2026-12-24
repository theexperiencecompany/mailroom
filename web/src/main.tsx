import "./fonts/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { queryClient } from "./lib/api.ts";
import { BASE } from "./lib/mode.ts";
import { ROUTES } from "./routes.tsx";
import { TooltipProvider } from "./ui/tooltip.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("The page has no #root element");

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delay={350}>
        <RouterProvider router={createBrowserRouter(ROUTES, { basename: BASE || "/" })} />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
