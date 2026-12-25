import type { RouteObject } from "react-router";
import { BouncesPage } from "./pages/bounces/bounces-page.tsx";
import { SuppressedPage } from "./pages/bounces/suppressed-page.tsx";
import { AudiencesPage } from "./pages/broadcasts/audiences-page.tsx";
import { BroadcastPage } from "./pages/broadcasts/broadcast-page.tsx";
import { BroadcastsPage } from "./pages/broadcasts/broadcasts-page.tsx";
import { DomainPage } from "./pages/domains/domain-page.tsx";
import { DomainsPage } from "./pages/domains/domains-page.tsx";
import { EmailPage } from "./pages/email/email-page.tsx";
import { EmailsPage } from "./pages/emails/emails-page.tsx";
import { NotFound } from "./pages/not-found.tsx";
import { OverviewPage } from "./pages/overview/overview-page.tsx";
import { ConnectPage, ReplaceKeyPage } from "./pages/providers/connect-page.tsx";
import { ProvidersPage } from "./pages/providers/providers-page.tsx";
import { TypePage } from "./pages/types/type-page.tsx";
import { TypesPage } from "./pages/types/types-page.tsx";
import { Shell } from "./shell/shell.tsx";

export const ROUTES: RouteObject[] = [
  {
    element: <Shell />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: "emails", element: <EmailsPage /> },
      { path: "emails/:id", element: <EmailPage /> },
      { path: "broadcasts", element: <BroadcastsPage /> },
      { path: "broadcasts/audiences", element: <AudiencesPage /> },
      { path: "broadcasts/:id", element: <BroadcastPage /> },
      { path: "types", element: <TypesPage /> },
      { path: "types/:id", element: <TypePage /> },
      { path: "bounces", element: <BouncesPage /> },
      { path: "bounces/suppressed", element: <SuppressedPage /> },
      { path: "domains", element: <DomainsPage /> },
      { path: "domains/:name", element: <DomainPage /> },
      { path: "providers", element: <ProvidersPage /> },
      { path: "providers/connect/:provider", element: <ConnectPage /> },
      { path: "providers/:connection/key", element: <ReplaceKeyPage /> },
      { path: "*", element: <NotFound /> },
    ],
  },
];
