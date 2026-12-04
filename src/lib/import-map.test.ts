import { describe, expect, it } from "vitest";

import { parseCsv } from "./csv";
import { mapImport } from "./import-map";

const map = (csv: string) => mapImport(parseCsv(csv));

describe(mapImport, () => {
  it("reads a Bitwarden export, keeping custom fields and extra URLs", () => {
    const { inputs, skipped } = map(
      "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n" +
        ',,login,Acme WP,hello,pin: 1234,0,"https://acme.test,https://acme.test/admin",admin,hunter2,JBSWY3DP\n' +
        ",,note,Wifi,the code is 9,,0,,,,\n"
    );
    expect(skipped).toStrictEqual([]);
    expect(inputs[0]).toMatchObject({
      secret: { password: "hunter2", totpSecret: "JBSWY3DP" },
      title: "Acme WP",
      type: "login",
      url: "https://acme.test",
      username: "admin",
    });
    expect(inputs[0]?.secret.notes).toBe(
      "hello\n\nhttps://acme.test/admin\n\npin: 1234"
    );
    expect(inputs[1]).toMatchObject({ title: "Wifi", type: "note" });
  });

  it("reads a 1Password export with tags", () => {
    const { inputs } = map(
      "Title,Url,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes\n" +
        'Mail,https://m.test,me,pw,otpauth://totp/x?secret=AB,false,false,"client;prod",n\n'
    );
    expect(inputs[0]).toMatchObject({
      secret: {
        notes: "n",
        password: "pw",
        totpSecret: "otpauth://totp/x?secret=AB",
      },
      tags: ["client", "prod"],
      title: "Mail",
    });
  });

  it("names browser rows after the site when there is no name column", () => {
    const { inputs } = map(
      "url,username,password,httpRealm\nhttps://shop.test/login,bob, pw ,\n"
    );
    expect(inputs[0]).toMatchObject({
      secret: { password: " pw " },
      title: "shop.test",
      username: "bob",
    });
  });

  it("keeps tags that don't fit as a note instead of dropping them", () => {
    const tag = "x".repeat(40);
    const { inputs } = map(`title,password,tags\nA,pw,${tag}\n`);
    expect(inputs[0]?.tags).toStrictEqual([]);
    expect(inputs[0]?.secret.notes).toBe(`Tags: ${tag}`);
  });

  it("reports rows it cannot import by line, and imports the rest", () => {
    const { inputs, skipped } = map(
      `title,password\nok,pw\n,\n${"t".repeat(200)},pw\n`
    );
    expect(inputs).toHaveLength(1);
    expect(skipped.map((s) => s.row)).toStrictEqual([3, 4]);
  });

  it("refuses a file whose columns it does not recognise", () => {
    expect(() => map("foo,bar\n1,2\n")).toThrow("columns");
    expect(() => map("")).toThrow("columns");
  });
});
