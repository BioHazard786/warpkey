import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Fragment, useRef } from "react";
import type { ComponentProps } from "react";

import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";

const LENGTH = 6;
const SLOTS =
  "*:data-[slot=input-otp-slot]:h-12 *:data-[slot=input-otp-slot]:w-9 *:data-[slot=input-otp-slot]:font-mono *:data-[slot=input-otp-slot]:text-xl sm:*:data-[slot=input-otp-slot]:w-11";
const HALVES = [
  [0, 1, 2],
  [3, 4, 5],
];

/** Six-digit code or PIN; submits its form (if any) once the last digit is in. */
export const OtpField = ({
  invalid = false,
  ...props
}: Pick<
  ComponentProps<typeof InputOTP>,
  "aria-label" | "autoFocus" | "disabled" | "onChange" | "value"
> & {
  id: string;
  invalid?: boolean;
  name?: string;
}) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <InputOTP
      aria-invalid={invalid ? true : undefined}
      autoComplete="one-time-code"
      containerClassName="justify-center"
      inputMode="numeric"
      maxLength={LENGTH}
      onComplete={() => input.current?.form?.requestSubmit()}
      pattern={REGEXP_ONLY_DIGITS}
      ref={input}
      required
      {...props}
    >
      {HALVES.map((slots, i) => (
        <Fragment key={slots[0]}>
          {i > 0 ? <InputOTPSeparator className="mx-1 sm:mx-2" /> : null}
          <InputOTPGroup className={SLOTS}>
            {slots.map((slot) => (
              <InputOTPSlot
                aria-invalid={invalid ? true : undefined}
                index={slot}
                key={slot}
              />
            ))}
          </InputOTPGroup>
        </Fragment>
      ))}
    </InputOTP>
  );
};
