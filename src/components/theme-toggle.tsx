import { IconBrightness } from "@tabler/icons-react";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { Button } from "@/components/ui/button";
import { notifyError } from "@/lib/errors";
import { setThemeFn } from "@/server/functions/theme";

const rootRoute = getRouteApi("__root__");

export const ThemeToggle = ({ withLabel = false }: { withLabel?: boolean }) => {
  const { theme } = rootRoute.useLoaderData();
  const router = useRouter();
  const save = useServerFn(setThemeFn);
  const next = theme === "dark" ? "light" : "dark";

  const toggle = async () => {
    // Flip the class right away; the cookie + reload of the root loader keep SSR in sync.
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      await save({ data: next });
      await router.invalidate();
    } catch (error) {
      notifyError(error);
    }
  };

  const label = `Switch to ${next} mode`;
  if (withLabel) {
    return (
      <Button className="justify-start" onClick={toggle} variant="ghost">
        <IconBrightness data-icon="inline-start" />
        {label}
      </Button>
    );
  }
  return (
    <Button aria-label={label} onClick={toggle} size="icon" variant="ghost">
      <IconBrightness />
    </Button>
  );
};
