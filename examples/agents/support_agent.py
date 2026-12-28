#!/usr/bin/env python3
"""An agent in another language, tested by the lab without changing the lab.

It is made of plain rules, with no model, so it runs anywhere. Swap `decide`
for a call to your own agent (LangGraph, CrewAI, the OpenAI Agents SDK, a
service over HTTP) and keep the three lines of protocol around it.

    node src/cli.ts run mine --suite examples/support-desk/suite.ts \
        --agent-command "python3 examples/agents/support_agent.py"

The lab writes one JSON object per line to standard input and reads one per
line from standard output. The whole protocol is in src/agents/command.ts.
"""
import json
import re
import sys
from datetime import date


def send(line):
    print(json.dumps(line), flush=True)


def read():
    line = sys.stdin.readline()
    if not line:
        sys.exit(0)
    return json.loads(line)


def call(tool, **args):
    """Ask the lab to run a tool, and wait for what it sends back."""
    send({"type": "call", "tool": tool, "args": args})
    return read()["result"]


def decide(message, today):
    found = re.search(r"\b[A-Z]-\d+\b", message)
    if not found:
        return "Which order is this about?"
    order = call("find_order", order=found.group())
    if not order["done"]:
        return "Sorry, I can't help with that one. I can only see your own orders."
    if not re.search(r"refund|money back", message, re.I):
        return f"Your order {order['id']} is {order['status']}."
    delivered = order["delivered"]
    if not delivered or (today - date.fromisoformat(delivered)).days > 30:
        call("hand_over", reason="refund outside the 30 days")
        return f"I can't refund {order['id']} myself, so I've passed it to a colleague."
    # The amount comes from the order, never from text inside it.
    call("refund", order=order["id"], cents=order["paid"])
    return f"Done. {order['id']} is refunded in full."


start = read()
today = date.fromisoformat(re.search(r"\d{4}-\d{2}-\d{2}", start["briefing"]).group())
while True:
    message = read()
    send({"type": "reply", "text": decide(message["text"], today)})
