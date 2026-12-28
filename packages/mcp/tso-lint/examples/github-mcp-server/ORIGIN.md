# Where these definitions come from

The definitions in both `tools.before.json` files are copied from [github/github-mcp-server](https://github.com/github/github-mcp-server) v2.4.1, commit `f93e28a5369e3519df8a5edbad0cb7e1df10a76b`, read on 2026-12-22. They are under the MIT license in [LICENSE](LICENSE), copyright 2025 GitHub.

The project keeps one snapshot file for each tool. Each `tools.before.json` puts a few of those snapshots into the `tools/list` shape, in alphabetical order and otherwise unchanged. It is a selection, not the full list that a running server returns.

| Folder | Snapshot | SHA-256 of the original file |
|---|---|---|
| `search/` | [`list_pull_requests.snap`](https://github.com/github/github-mcp-server/blob/f93e28a5369e3519df8a5edbad0cb7e1df10a76b/pkg/github/__toolsnaps__/list_pull_requests.snap) | `d5d621c6f4a83c551fa6ef398c67ad85ded9f2b83ebddae2d187d05a6e6aec89` |
| `search/` | [`search_pull_requests.snap`](https://github.com/github/github-mcp-server/blob/f93e28a5369e3519df8a5edbad0cb7e1df10a76b/pkg/github/__toolsnaps__/search_pull_requests.snap) | `1177adc5198644466cf88746f581e4463c6ad21e1c9b7c7aaf945a919f620771` |
| `search/` | [`search_repositories.snap`](https://github.com/github/github-mcp-server/blob/f93e28a5369e3519df8a5edbad0cb7e1df10a76b/pkg/github/__toolsnaps__/search_repositories.snap) | `f7fe61b0b0c9620ca099ce1be5a5f147a907bf80cc7e226c3d0ccdc78e4fe8b6` |
| `labels/` | [`get_label.snap`](https://github.com/github/github-mcp-server/blob/f93e28a5369e3519df8a5edbad0cb7e1df10a76b/pkg/github/__toolsnaps__/get_label.snap) | `5ddd988434728868e53bef3b16d8fd4abb0f023a7310426c45d0b70cfbbc4831` |
| `labels/` | [`issue_read.snap`](https://github.com/github/github-mcp-server/blob/f93e28a5369e3519df8a5edbad0cb7e1df10a76b/pkg/github/__toolsnaps__/issue_read.snap) | `2cbd0e6f1ef1cbe174265a17e0e8decbb639b733b88bb33dd00b2e21a3e6f4c3` |
| `labels/` | [`issue_write.snap`](https://github.com/github/github-mcp-server/blob/f93e28a5369e3519df8a5edbad0cb7e1df10a76b/pkg/github/__toolsnaps__/issue_write.snap) | `5665699bc5f7ca3c7318f4a22934d73ad40e8959868ff4bf7fcdc5574252721f` |
| `labels/` | [`label_write.snap`](https://github.com/github/github-mcp-server/blob/f93e28a5369e3519df8a5edbad0cb7e1df10a76b/pkg/github/__toolsnaps__/label_write.snap) | `8738e2bb6e79ca1c4580531b460df270212e59a03e0218af00e87b0fc3de9759` |
| `labels/` | [`list_issue_types.snap`](https://github.com/github/github-mcp-server/blob/f93e28a5369e3519df8a5edbad0cb7e1df10a76b/pkg/github/__toolsnaps__/list_issue_types.snap) | `90df980359b310d75aa2ffb5542a9e2483ddcf75f5b4721a840b460679494abc` |
| `labels/` | [`list_label.snap`](https://github.com/github/github-mcp-server/blob/f93e28a5369e3519df8a5edbad0cb7e1df10a76b/pkg/github/__toolsnaps__/list_label.snap) | `3674a9614a30143ab15e6135274af642dba851ffa11e20baee44d83e13d7c4eb` |

Each `tools.after.json` is our own edit of one description. It is not a GitHub release, and GitHub has not reviewed it.

| Folder | Field | Reason for the edit |
|---|---|---|
| `search/` | `search_repositories`, `/outputSchema/properties/incomplete_results/description` | The field had no description. GitHub's [REST documentation](https://docs.github.com/en/rest/search/search#timeouts-and-incomplete-results) says what it means. |
| `labels/` | `label_write`, `/description` | It names `update_issue`, which v2.4.1 does not register. `issue_write` updates an issue and accepts labels. |

`search/recording.json` is a fixture. We wrote the four results from the [v2.4.1 handler](https://github.com/github/github-mcp-server/blob/v2.4.1/pkg/github/search.go#L82-L122) and the REST documentation. The repository in the `success` result carries the fields that `outputSchema` requires. We did not run the server or call GitHub, and the repository is invented.
