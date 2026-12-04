import { IconExternalLink } from "@tabler/icons-react";
import { createFileRoute } from "@tanstack/react-router";

import { AsciiLogo } from "@/components/ascii-logo";
import { GithubIcon } from "@/components/brand-icons";
import { Section } from "@/components/page-header";
import { REPO_URL, SiteFooter } from "@/components/site-footer";
import { ThemeToggle } from "@/components/theme-toggle";

const GITHUB = "https://github.com/BioHazard786";

const link =
  "inline-flex items-center gap-1 underline underline-offset-4 hover:text-foreground";

const AboutPage = () => (
  <div className="relative flex min-h-svh flex-col">
    <div className="absolute top-4 right-4">
      <ThemeToggle />
    </div>
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-4 pt-16 pb-16 sm:px-6 sm:pt-20">
      <section className="flex flex-col gap-5">
        <AsciiLogo />
        <div className="flex flex-col gap-2">
          <h1 className="font-serif text-2xl tracking-tight text-balance sm:text-3xl">
            Client logins, out of the group chat.
          </h1>
          <p className="text-muted-foreground text-base leading-relaxed text-pretty">
            A self-hosted credential vault for small agencies: encrypted at
            rest, shared per project or per credential, and every reveal on the
            record.
          </p>
        </div>
      </section>
      <Section title="The Warp family">
        <p className="text-muted-foreground text-sm leading-relaxed">
          Warpkey is part of Warp, a family of small open-source tools. See them
          all at{" "}
          <a
            className={link}
            href="https://warplabs.info"
            rel="noopener noreferrer"
            target="_blank"
          >
            warplabs.info <IconExternalLink className="size-3.5" />
          </a>
          , or read the{" "}
          <a
            className={link}
            href={REPO_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            <GithubIcon className="size-3.5" /> Warpkey source
          </a>
          .
        </p>
      </Section>
      <Section title="The developer">
        <p className="text-muted-foreground text-sm leading-relaxed">
          Built and maintained by Mohd Zaid (
          <a
            className={link}
            href={GITHUB}
            rel="noopener noreferrer"
            target="_blank"
          >
            @BioHazard786
          </a>
          ). Everything here is open source: bug reports, ideas and pull
          requests are welcome.
        </p>
      </Section>
    </main>
    <div className="mx-auto w-full max-w-3xl px-4 pb-8 sm:px-6">
      <SiteFooter />
    </div>
  </div>
);

export const Route = createFileRoute("/about")({
  component: AboutPage,
  head: () => ({ meta: [{ title: "About · Warpkey" }] }),
});
