---
layout: post
date: 2026-12-09
title: "Reimplementing a paid service took its costs from 180 USD to 1 USD per month"
description: "We replaced a screenshot API with our own version on Cloudflare Browser Run. It costs about 1 USD a month, and it fits our product far better. The Saaspocalypse is coming."
image: /images/screenshot-api-mirror.jpg
---

![A bathroom mirror with "Dear Screenshot API, it's not you, it's me. (OK, it's you.)" written on it in red lipstick, the lipstick lying open on the sink.](/images/screenshot-api-mirror.jpg)

My products make online scoreboards and leaderboards, and every one of them requires a "screenshot" image: for sharing on WhatsApp or LinkedIn, on the user's overview page, and as a download. Making those images used to cost us about **180 USD a month**. Since last week it costs about **1 USD**.

This is a tiny example of what has been called the "Saaspocalypse", which is the ongoing value destrucion for SaaS products due to AI.

Here's the timeline of how I ended up paying and then cancelling a 180 USD service:

## Built, bought, rebuilt

**2021: I built it.** [A little Python service](/blog/social-media-image-generation-python/) opened a page in a headless browser and took a screenshot. The core was 11 lines. Keeping a browser alive inside Docker was the hard part.

**2023: I bought it.** I switched to a screenshot API: send it a URL, get a picture back. It worked, and I stopped thinking about it.

**2026: it broke.** The bill grew with traffic. In January the API got slow, our servers waited politely for every picture, and the whole site went down. A nice-to-have preview image had become a single point of failure.

**December 2026: we rebuilt it.** [A colleague](https://daniil.de), working with Claude Code, moved it to Cloudflare's Browser Run, a headless browser billed by the hour. (Cloudflare is not paying me for this. I wish.)

In the first week of December we took **15,280 pictures** with **4.4 hours** of browser time. Our plan includes 10 hours a month, and each extra hour costs 9 cents. So December costs about **90 cents**. Ten times the traffic would cost about 17 USD.

## Not only cheaper, but better

The interesting part is that **what we built is better than what we bought**, because it was built for one customer: us. A screenshot API knows nothing about my product. Ours does:

- **It only takes a picture when something changed**, in the background. 
- **It never saves an error page as a user's picture**, because it waits for a part of the page that only a working scoreboard or leaderboard has.
- **It crops to what matters.** A sports scoreboard is often a thin bar at the bottom of the screen, so it photographs just that bar, not a white page with a stripe in it.
- **It cannot take the site down.** If Cloudflare has a bad day, people see a placeholder.

None of this is about screenshots. It is about *my product*. A vendor builds for the average customer. An internal tool is built for the only customer it has.

## My take on the SaaSpocalypse

In my opinion most talk about AI killing SaaS is overblown. But one corner is in real trouble:

**If you sell a small tool to people who run their own servers, your revenue is probably going to zero.**

You used to pay 180 USD a month because building it yourself cost an engineer two weeks. Now our team of 3 merges almost 300 changes a month, 100% written with AI. This rebuild needed one person and a few hours. So the choice is no longer "pay, or lose two weeks". It is "pay for a generic tool, or get one that fits your system like a glove for almost nothing". The generic tool loses twice.

Screenshot APIs, PDF generators, image resizers, form backends: small, well-defined jobs, sold to exactly the people who can now rebuild them in an afternoon.

What does this take mean for my business? I ~~hope~~ believe that I am fine in the near term, because my customers are sports clubs, teachers and event organisers. They will never run a server. So the question is not "is your product small?" but "**could your customer build it?**"

If your customers are developers, your ship is leaking badly. Check the life-boats now.

Thanks for reading! 👋
