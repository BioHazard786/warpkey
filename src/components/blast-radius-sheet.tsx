import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { When } from "@/components/when";
import { notifyError, notifySuccess } from "@/lib/errors";
import { blastRadiusFn, flagExposedFn } from "@/server/functions/members";

type Report = Awaited<ReturnType<typeof blastRadiusFn>>;

export interface BlastRadiusTarget {
  name: string;
  /** Limits the report to one project (for its managers). */
  projectId?: string;
  userId: string;
}

const List = ({
  report,
  scoped,
}: {
  report: Report | null;
  scoped: boolean;
}) => {
  if (report === null) {
    return <Spinner />;
  }
  if (report.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        They haven&apos;t revealed any credential that still exists.
      </p>
    );
  }
  return (
    <ItemGroup>
      {report.map((c) => (
        <Item key={c.id} variant="outline">
          <ItemContent>
            <ItemTitle>{c.title}</ItemTitle>
            <ItemDescription>
              {scoped ? "" : `${c.projectName} · `}seen{" "}
              <When dateOnly value={c.lastRevealedAt} />
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            {c.needsRotation ? (
              <Badge variant="outline">rotation due</Badge>
            ) : null}
            <Badge variant={c.exposed ? "destructive" : "secondary"}>
              {c.exposed ? "exposed" : "rotated since"}
            </Badge>
          </ItemActions>
        </Item>
      ))}
    </ItemGroup>
  );
};

const Body = ({ target }: { target: BlastRadiusTarget }) => {
  const load = useServerFn(blastRadiusFn);
  const flag = useServerFn(flagExposedFn);
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);

  const query = { projectId: target.projectId, userId: target.userId };

  useEffect(() => {
    load({ data: { projectId: target.projectId, userId: target.userId } })
      .then(setReport)
      .catch(notifyError);
  }, [load, target.projectId, target.userId]);

  const exposed = report?.filter((c) => c.exposed) ?? [];
  const unflagged = exposed.filter((c) => !c.needsRotation).length;

  const flagAll = async () => {
    setBusy(true);
    try {
      const { flagged } = await flag({ data: query });
      setReport(await load({ data: query }));
      notifySuccess(
        `${flagged} credential${flagged === 1 ? "" : "s"} flagged for rotation`
      );
    } catch (error) {
      notifyError(error);
    }
    setBusy(false);
  };

  return (
    <>
      <SheetHeader>
        <SheetTitle>What {target.name} has seen</SheetTitle>
        <SheetDescription>
          Every credential they revealed{target.projectId ? " here" : ""}.
          &ldquo;Exposed&rdquo; ones haven&apos;t changed since, so they may
          still know the secret.
        </SheetDescription>
      </SheetHeader>
      <div className="flex-1 px-4">
        <List report={report} scoped={Boolean(target.projectId)} />
      </div>
      <SheetFooter>
        <Button disabled={busy || unflagged === 0} onClick={flagAll}>
          {busy ? <Spinner /> : null}
          Flag {unflagged > 0 ? unflagged : ""} exposed for rotation
        </Button>
      </SheetFooter>
    </>
  );
};

/** A person's offboarding checklist: what they revealed, exposed first. */
export const BlastRadiusSheet = ({
  onClose,
  target,
}: {
  onClose: () => void;
  target: BlastRadiusTarget | null;
}) => (
  <Sheet onOpenChange={(open) => !open && onClose()} open={target !== null}>
    <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
      {target ? (
        <Body key={`${target.userId}-${target.projectId}`} target={target} />
      ) : null}
    </SheetContent>
  </Sheet>
);
