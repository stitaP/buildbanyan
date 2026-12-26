import type { IncomingMessage, ServerResponse } from "node:http";
export declare function hashPassword(pw: string): string;
export declare function checkPassword(pw: string, saved: string): boolean;
export interface SignIn {
    on(): boolean;
    ok(req: IncomingMessage): boolean;
    handle(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean>;
}
/** `saved` is read on every request, so a changed password signs every other device out at once. */
export declare function signIn(saved: () => string, token: string, now?: () => number): SignIn;
