import { DurableObject } from "cloudflare:workers";

export class Counter extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);

        this.ctx.storage.sql.exec(`
            CREATE TABLE IF NOT EXISTS counter (
                id INTEGER PRIMARY KEY,
                value INTEGER NOT NULL
            )
        `);

        this.ctx.storage.sql.exec(`
            INSERT OR IGNORE INTO counter (id, value)
            VALUES (1, 0)
        `);
    }

    async fetch(request) {
        if (request.method === "GET") {
            const row = this.ctx.storage.sql
                .exec("SELECT value FROM counter WHERE id = 1")
                .toArray()[0];

            return Response.json(
                { value: row.value },
                { headers: { "Cache-Control": "no-store" } }
            );
        }

        if (request.method === "POST") {
            this.ctx.storage.sql.exec(
                "UPDATE counter SET value = value + 1 WHERE id = 1"
            );

            const row = this.ctx.storage.sql
                .exec("SELECT value FROM counter WHERE id = 1")
                .toArray()[0];

            return Response.json(
                { value: row.value },
                { headers: { "Cache-Control": "no-store" } }
            );
        }

        return new Response("Method not allowed", {
            status: 405,
            headers: { "Allow": "GET, POST" }
        });
    }
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        if (url.pathname === "/api/counter") {
            const id = env.COUNTER.idFromName("global-counter");
            const counter = env.COUNTER.get(id);
            return counter.fetch(request);
        }

        return env.ASSETS.fetch(request);
    }
};