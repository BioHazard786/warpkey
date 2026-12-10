import BoringAvatar from "boring-avatars";
import { cn } from "cn";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { AVATAR_COLORS } from "@/lib/avatar-colors";

/** A marble tile generated from the name, like the other warp tools' workspaces. */
export const ProjectAvatar = ({
  className,
  name,
}: {
  className?: string;
  name: string;
}) => (
  <Avatar className={cn("rounded-md after:rounded-md", className)}>
    <AvatarFallback className="overflow-hidden rounded-md">
      <BoringAvatar
        // Beats the svg sizing rules of menus and sidebar buttons.
        className="size-full!"
        colors={AVATAR_COLORS}
        name={name}
        square
        title={false}
        variant="marble"
      />
    </AvatarFallback>
  </Avatar>
);
