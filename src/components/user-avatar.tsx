import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { SessionActor } from "@/server/session";

/** The provider photo when there is one, otherwise the first letter of the name. */
export const UserAvatar = ({
  user,
}: {
  user: Pick<SessionActor, "image" | "name">;
}) => (
  <Avatar className="rounded-none after:rounded-none">
    <AvatarImage
      alt=""
      className="rounded-none"
      referrerPolicy="no-referrer"
      src={user.image ?? undefined}
    />
    <AvatarFallback className="rounded-none">
      {user.name.charAt(0).toUpperCase()}
    </AvatarFallback>
  </Avatar>
);
