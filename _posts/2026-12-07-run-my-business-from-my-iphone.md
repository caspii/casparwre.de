---
layout: post
date: 2026-12-07
title: "The last building block is in place: I can now run my business from my iPhone"
description: Two small changes meant my laptop no longer has to come with me. Here is how I build, ship, measure and do customer support for KeepTheScore, Leaderboarded and ScoreJudge from my phone.
image: /images/iphone-towel-off.jpg
---

![An iPhone, switched off, lying on a colourful zigzag beach towel in the sun.](/images/iphone-towel-off.jpg)

As of this week, I can run my business entirely from my phone. 

My business consists of three software products (KeepTheScore, Leaderboarded and ScoreJudge), which together make $250,000 a year, approximately. 

For the past 5 years, whenever I travelled, my laptop came with me everywhere, just in case. No longer!

## What running the business means

Every week, four things need to happen:

- **Build:** write code, fix bugs, write help pages and blog posts.
- **Ship:** put the new version live (aka deployment).
- **Measure:** revenue, signups, split tests, errors.
- **Support:** answer customer email, issue refunds, fix boards that broke an hour before a tournament.

Until recently my phone could do part of the last one. The rest needed the laptop.

## How it works

I am a heavy user of Claude Code. I use it on my laptop as well as the Claude app on my phone. 

The catch: the Claude app was a lot less capable than Claude on my laptop.

On my laptop, Claude runs on my own machine. That machine has everything: a file with all the passwords, a direct connection to the production database, the deploy script and a handful of small tools I have installed over the years.

However, when I start a session from my phone, it runs on Anthropic's servers instead (the cloud). Every session starts on a fresh, empty computer. It has a copy of my code and nothing else. No passwords, no tools. And its network only lets through ordinary web traffic, so it cannot connect to my database at all, whatever settings I choose.

So the fix was to make everything Claude needs reachable over the web, with the keys stored in the cloud environment instead of on my laptop:

- **Customer and account actions** (refunds, plan changes, board fixes) go through an admin API, a set of web addresses on my own site. Each one checks the key and writes an entry to an audit log.
- **Questions about the data** go through the same admin API, read-only (more below).
- **Deploying** runs on GitHub's servers instead of my laptop (also below).
- **Tools** get installed by a small script at the start of every cloud session.

Once that was done, my phone could do everything my laptop could.

The other half is a folder of instructions called **skills**. A skill is a short manual for one recurring job. It is written once and reused every time. We now have about 40 of them. Some examples:

- **Customer support:** read the email, look up the account, work out what actually happened, fix it (extend a plan, refund an order, restyle a board), then draft a reply. This uses the excellent but quite expensive Superhuman app which comes with an MCP server.
- **Inbox triage:** go through the inbox, draft replies where it is confident, and label everything else "Needs Caspar". Anyone who has paid us gets flagged.
- **Business overview:** a daily or weekly report per product with visits, signups and revenue, and what changed.
- **Split test analysis:** did the new pricing page win, or was it noise?
- **Bespoke design:** turn a customer's mockup into a working scoreboard design and check it on the live board (this works ridiculously well, by the way. I provide Claude with the URL of the customer's website, and it applies the design automatically). 
- **Fix error reports:** go through the latest crashes and fix the ones that can be fixed in code. For the record, this uses a service called Sentry.io

Each skill also says what not to do. The inbox skill drafts but never sends. Every change to a customer's account goes into an audit log, with a note saying why.

## The two missing pieces added this week

Two things still needed the laptop.

### 1. Deploying

Deploying means putting a new version of the website live. Until now this was a script that ran on my laptop, because my laptop held the keys to the servers.

The deploy now runs as a GitHub Action (a job that runs on GitHub's servers). I start it from my phone, and it waits for an approval before it touches anything. The server keys live on GitHub, not on any laptop or phone, and only the main branch can deploy.

Combined with [preview deployments](/blog/setting-up-preview-deployments/), which I set up last year, the flow is now:

1. Ask for a change.
2. Open the preview link (a private copy of the site with the change in it).
3. Check it on the phone.
4. Approve and deploy.

### 2. Data

The reports need the production database (where all the boards, users and orders live). My laptop could connect to it. Claude running in the cloud could not.

So we added a read-only query endpoint to our admin API. Claude can ask the database questions, but the database refuses anything that would change data, and stops any query that runs longer than 30 seconds.

This matters more than it sounds. Recently sales on one product dropped sharply and we only noticed ten days later. An automatic check every morning would have caught it in about two. That check can now run in the cloud on a schedule, with no laptop involved.

Given that I once [deleted the production database by accident](/blog/deleting-the-production-database/), the read-only part was not optional.

## What still works better on a laptop

- Visual design. Judging a scoreboard meant for a TV on a 6-inch screen is hard.
- Long planning sessions.
- Reading large, risky changes line by line, for example anything that touches payments. That is a choice, not a limitation.

## Some caveats

The AI does the typing, the lookups and the first drafts. I still make every decision that matters, and I check the work. Well, mostly.

Writing and fixing the skills took many evenings, and they still go wrong sometimes. When they do, I fix the skill so it doesn't happen again.

## What's next?

Am I moving towards full automation where Claude does everything? Frankly, yes. More on that another time. 
