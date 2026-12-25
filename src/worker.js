import { DurableObject } from "cloudflare:workers";

export class Counter extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
    }
}

export default {
    fetch(request, env) {
        return env.ASSETS.fetch(request);
    }
};