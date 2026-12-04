import BoringAvatar from "boring-avatars";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { SessionActor } from "@/server/session";

// The family's pastel series palette, so generated avatars match the other warp tools.
const COLORS = ["#38bdf8", "#fb923c", "#a78bfa", "#fbbf24", "#f472b6"];

/** The provider photo when there is one, otherwise a beam avatar generated from the name. */
export const UserAvatar = ({
  className,
  user,
}: {
  className?: string;
  user: Pick<SessionActor, "image" | "name">;
}) => (
  <Avatar className={className}>
    {user.image ? (
      <AvatarImage alt="" referrerPolicy="no-referrer" src={user.image} />
    ) : null}
    <AvatarFallback className="overflow-hidden">
      <BoringAvatar
        // Beats the svg sizing rules of menus and sidebar buttons.
        className="size-full!"
        colors={COLORS}
        name={user.name}
        title={false}
        variant="beam"
      />
    </AvatarFallback>
  </Avatar>
);
