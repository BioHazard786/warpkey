import { Link } from "@tanstack/react-router";

import { Marker, MarkerContent } from "@/components/ui/marker";

export const REPO_URL = "https://github.com/BioHazard786/warpkey";

/** The footer every warp tool ends with. */
export const SiteFooter = () => (
  <footer className="w-full print:hidden">
    <Marker variant="footer">
      <MarkerContent>
        warpkey · <Link to="/about">about</Link> ·{" "}
        <a href={REPO_URL} rel="noopener noreferrer" target="_blank">
          open source
        </a>
      </MarkerContent>
    </Marker>
  </footer>
);
