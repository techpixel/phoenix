import { App } from "@slack/bolt";
import { mkdir } from "node:fs/promises";

const dm = 'D06TCDF7AH5';

const path = "./data/tracking.json";

// create data, history, and threads directories if they don't exist
await mkdir("./data", { recursive: true });
await mkdir("./history", { recursive: true });
await mkdir("./threads", { recursive: true });

// create tracking.json if it doesn't exist
try {
    await Bun.file(path).json();
} catch {
    await Bun.write(path, JSON.stringify({ nextCursor: undefined, progress: 0 }, null, 2));
}    

const file = Bun.file(path);
const contents = await file.json();

function fetchNextCursor(): string | undefined {
    return contents.nextCursor;
}

function setNextCursor(cursor: string) {
    contents.progress = (contents.progress || 0) + 1;
    contents.nextCursor = cursor;
    Bun.write(path, JSON.stringify(contents, null, 2));
}

const app = new App({
    token: process.env.SLACK_BOT_TOKEN,
    signingSecret: process.env.SLACK_SIGNING_SECRET,
}); 

async function processThreads(file: string) {
    console.log(`processing threads for file: ${file}`);
    
    const fileContents = await Bun.file(file).json();

    for (const message of fileContents) {
        if (message.thread_ts && !message.is_thread) {
            console.log(`fetching thread for message ts: ${message.ts}`);
            const thread = await app.client.conversations.replies({
                channel: dm,
                ts: message.thread_ts,
                include_all_metadata: true,
            }).catch((error) => {
                console.error("Error fetching thread:", error);
            });

            if (thread && thread.messages) {
                Bun.write(`./threads/${message.thread_ts}.json`, JSON.stringify(thread.messages, null, 2));
                console.log(`Wrote thread with ${thread.messages.length} messages to ./threads/${message.thread_ts}.json`);
            } else {
                console.log(`No messages found in thread for ts: ${message.thread_ts}`);
            }
        }
    }
}

async function fetchSlackHistory(cursor?: string) {
    if (contents.nextCursor === 'complete') {
        console.log(`process already complete, exiting`);
        return true;
    }

    console.log(`paging... current cursor: ${cursor}. progress: ${contents.progress || 0}`);

    const history = await app.client.conversations.history({
        channel: dm,
        cursor,
        include_all_metadata: true,
    }).catch((error) => {
        console.error("Error fetching history:", error);
    });

    console.log(`fetched history for cursor: ${cursor}. length: ${history?.messages?.length}`);

    if (history && history.messages) {
        Bun.write(`./history/${cursor || 'start'}.json`, JSON.stringify(history.messages, null, 2));

        processThreads(`./history/${cursor || 'start'}.json`);

        console.log(`Wrote ${history.messages.length} messages to ./history/${cursor || 'start'}.json`);

        if (history.response_metadata?.next_cursor) {
            setNextCursor(history.response_metadata?.next_cursor);
            console.log(`Next cursor: ${history.response_metadata?.next_cursor}`);
            fetchSlackHistory(history.response_metadata?.next_cursor);
        } else {
            if (!history.has_more) {
                console.log(`process complete, no more history to fetch`);
                setNextCursor('complete')
                return true;
            }

            throw new Error("No next cursor found, reached the end of history");
        }
    } else {
        throw new Error("No messages found in the response");
    }
}

const now = new Date();
await fetchSlackHistory(fetchNextCursor());
console.log(`took ${(new Date().getTime() - now.getTime()) / 1000} seconds`);