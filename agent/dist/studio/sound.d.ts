export declare const RATE = 22050, MUSIC: string[];
export declare const run: (cmd: string, args: string[], env?: Record<string, string>) => Promise<boolean>;
/** The sound samples of a 16-bit mono WAV file. */
export declare function samples(wav: Buffer): Buffer;
export declare function wav(data: Buffer): Buffer;
/** Say one line. `pitch` above 1 is a higher voice, so each character sounds like someone else. Null: this computer has no voice. */
export declare function say(dir: string, name: string, text: string, pitch?: number): Promise<Buffer | null>;
export declare const NO_VOICE = "This computer has no voice (macOS and Windows have one; on Linux install espeak-ng), so the words are shown on the screen.";
/** The same mood and length always give the same music. */
export declare function music(mood: string, seconds: number): Float32Array;
/** Put the spoken lines on the time line, with the music lower while somebody speaks. */
export declare function mix(dir: string, seconds: number, lines: {
    at: number;
    data: Buffer;
}[], mood?: string): string;
