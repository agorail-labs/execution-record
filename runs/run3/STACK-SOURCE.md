# Run 3 stack source

Each repetition ran two merchant stacks and one shopping stack under
`stack-a/`, `stack-b/` and `work/` directories in its `rep<N>/` folder.
The stack trees were working copies of the AP2 samples at the pinned
commit

    google-agentic-commerce/AP2
    e1ea56db72a6385bce3e5c1112b3a56ce60acb43

and are not reproduced in this repository; take them from that commit.
The only difference from the pinned tree was data, not code: in
`stack-a`, the merchant agent's `agent.json` URL was set to the
deployment port 18001 (stack-b used 18002 the same way), because the
sample hardcodes its port in code. Everything else in the repetition
folders is retained as run: the raw protocol objects, the buyer
scripts' outputs, the logs, the built records and the checker outputs.
