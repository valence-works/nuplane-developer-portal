# Packboat product review

Start here for a discovery conversation or architecture review. [Vision](vision.md) defines the approved product boundaries. [Roadmap](roadmap.md) gives issue order and acceptance. [Implementation checkpoint](checkpoint.md) gives the last examined revision, evidence and next question. The [decision register](decisions/README.md) records why a boundary exists. The [field guide](https://packboat-field-guide.sfmskywalker.chatgpt.site/) illustrates the experience.

## Bring the implementation into the conversation

1. The implementer updates the checkpoint in the PR that changes behavior. Record the base commit, PR and issue, what a user can do, what ran and where, and what remains uncertain. Link the relevant code, test, run or signed-in screenshot. After qualification, record the resulting main and staging evidence in the issue or checkpoint. An older checkpoint remains legible through Git history.
2. The owner gives a reviewer, including ChatGPT, a link to this page and the checkpoint at a **particular commit**. A reviewer with repository access can open those links. For a reviewer without repository access, share the files at that revision plus the cited diff and sanitized evidence. Keep private operational data and credentials out of the packet.
3. The reviewer follows the affected journey from the current product through its API and tests. Post findings in the linked issue or PR with the revision reviewed, observed behavior, evidence, uncertainty and one concrete question. A response in chat can be brought back by the owner. Distinguish a proposal, a human decision, a merged change and a qualified deployment.
4. The owner resolves consequential choices in the issue or PR. Record the accepted choice, alternatives, consequences and evidence in a decision record. The implementer links it from the roadmap or checkpoint and ships the smallest verifiable increment. Routine implementation details stay in the PR.

## Start the next architecture review

> Read the [release checkpoint at 94d0995](https://github.com/valence-works/packboat/blob/94d0995acb9b521934927c5f8723a9d584895d99/docs/product/checkpoint.md) and [the acceptance criteria for #50](https://github.com/valence-works/packboat/issues/50). An owner wants to add a monitoring service to a saved environment and connect it to an existing application. What can today's placement API and template manifest already express? Which binding, approval and recovery records would be new? Follow the code and tests, then propose the smallest increment that lets the owner review the change before any provider write.

A reviewer can trace an actual placement through the [typed relationship API](../api/connected-system.md), see the [Orchard template's executable contract](../deployment-template-contract.md), and compare [hosted approval and recovery](../../tests/hosted-berth.mjs) with the proposed multi-resource semantics. Record the reviewed commit and any consequential decision in #50. The product owner can carry a ChatGPT review back to the issue when the reviewer has read-only access.
