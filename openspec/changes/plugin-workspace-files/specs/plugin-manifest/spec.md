# Spec Delta

## ADDED Requirements

### Requirement: Workspace-files permission

The manifest permission vocabulary SHALL include `workspace:files` in addition to `workspace:read`, `workspace:write`, `workspace:list` and `events:subscribe`. `workspace:files` SHALL require `workspace:read`, SHALL NOT imply `workspace:write`, and SHALL be granted independently of `workspace:list`. A manifest that uses the permission SHALL set an `engines.exo` range that excludes shells without it.

#### Scenario: Valid declaration

- **WHEN** a manifest declares `workspace:read` and `workspace:files`
- **THEN** validation accepts it and the plugin may request general file operations

#### Scenario: Files without read

- **WHEN** a manifest declares `workspace:files` without `workspace:read`
- **THEN** validation fails with `invalid-manifest` and no permission is granted

#### Scenario: Files does not grant save

- **WHEN** a manifest declares `workspace:files` but not `workspace:write`
- **THEN** validation succeeds, but the plugin has no open-document save or `requestNewFile` capability

#### Scenario: Duplicate permission

- **WHEN** a manifest lists `workspace:files` twice
- **THEN** validation fails with `invalid-manifest`

#### Scenario: Engine gate for older shells

- **WHEN** a manifest uses `workspace:files` and its `engines.exo` range excludes a shell that lacks the permission
- **THEN** that shell reports `incompatible-engine` before validating the permission vocabulary

### Requirement: Workspace-files consent display

The first-grant consent prompt SHALL describe `workspace:files` as permission to create, replace and delete workspace files outside the open-document save flow and the Save As dialog, SHALL state that it applies to any non-reserved workspace path the plugin can reach, and SHALL include the permission in the existing sorted-permission fingerprint input. No new manifest field or separate fingerprint input SHALL be added.

#### Scenario: Consent names create, replace and delete

- **WHEN** a manifest declaring `workspace:files` is shown for consent
- **THEN** the prompt states that the plugin can create, replace and delete workspace files

#### Scenario: Broad scope is disclosed

- **WHEN** the prompt explains `workspace:files`
- **THEN** it says the permission is not limited to a cache directory and covers any non-reserved workspace path

#### Scenario: Adding the permission re-prompts

- **WHEN** an already-approved plugin adds `workspace:files` to its permissions
- **THEN** the sorted permission input changes, the fingerprint changes and fresh consent is required before a frame mounts

#### Scenario: Existing approval is unchanged

- **WHEN** a plugin does not declare `workspace:files`
- **THEN** its fingerprint input and stored consent are unchanged

#### Scenario: Permission is separate from write

- **WHEN** a manifest declares `workspace:write` without `workspace:files`
- **THEN** the prompt describes only open-document writes and the plugin gets no general file operation

## MODIFIED Requirements

### Requirement: Manifest validation

The shell SHALL fetch each manifest with credentials omitted, a 5-second timeout,
a 256 KiB response cap and a JSON-compatible `Content-Type`, SHALL validate the
entire document against the shared v1 manifest schema before any UI beyond a
loading row or any frame, including rejecting unknown fields, SHALL validate
`contributes.configuration` against the configuration rules in this spec, and
SHALL treat validation as all-or-nothing.

#### Scenario: Required identity fields

- **WHEN** a manifest omits `id`, `name`, `version`, `publisher.name`,
  `engines.exo`, `runtime.entry` or `permissions`
- **THEN** validation fails with `invalid-manifest` and the missing field is named

#### Scenario: Permission vocabulary

- **WHEN** a manifest lists a permission outside `workspace:read`,
  `workspace:write`, `workspace:list`, `workspace:files` or `events:subscribe`,
  or lists duplicates
- **THEN** validation fails instead of granting a subset

#### Scenario: Write implies read

- **WHEN** a manifest grants `workspace:write` without `workspace:read`
- **THEN** validation fails rather than silently adding or dropping a permission

#### Scenario: Listing requires read

- **WHEN** a manifest grants `workspace:list` without `workspace:read`
- **THEN** validation fails with `invalid-manifest` and no listing permission is granted

#### Scenario: Files requires read

- **WHEN** a manifest grants `workspace:files` without `workspace:read`
- **THEN** validation fails with `invalid-manifest` and no file-operation permission is granted

#### Scenario: Glob vocabulary

- **WHEN** a `fileEditors` glob contains negation, a regex construct, a leading
  slash, `..` or NUL, or is longer than 200 characters
- **THEN** validation rejects that contribution with `invalid-glob`

#### Scenario: Contribution limit

- **WHEN** a manifest declares more than 20 `fileEditors` contributions
- **THEN** validation fails with `invalid-manifest` and none of the excess
  contributions are registered

#### Scenario: Editor entry is required and relative

- **WHEN** a `fileEditors` contribution omits `entry`, uses an absolute URL,
  contains a fragment, a query or a `..` segment, or does not name an HTML page
- **THEN** validation rejects that contribution with `invalid-manifest` and the
  contribution is not registered

#### Scenario: Unknown manifest fields

- **WHEN** a manifest contains an unknown field at any level
- **THEN** validation fails with `invalid-manifest` and no field is ignored or
  preserved as trusted data

#### Scenario: Reserved configuration contribution

- **WHEN** a v1 manifest declares `contributes.configuration`
- **THEN** validation accepts the contribution and exposes its settings instead
  of rejecting it as reserved

#### Scenario: Valid configuration contribution

- **WHEN** a v1 manifest declares a valid `contributes.configuration`
- **THEN** validation succeeds and the declared settings are exposed

#### Scenario: Invalid configuration contribution

- **WHEN** a v1 manifest declares `contributes.configuration` that violates the
  shape, type, default, enum or scope rules
- **THEN** validation fails with `invalid-manifest`, names the failing field and
  the plugin is not loaded

#### Scenario: Content type is not JSON

- **WHEN** the manifest response omits `Content-Type` or serves a non-JSON media
  type
- **THEN** the plugin is reported with `invalid-manifest` before the body is parsed

#### Scenario: Transport failures

- **WHEN** the manifest request fails at the network layer, times out, is blocked
  by CORS, returns a non-success status or exceeds the size cap
- **THEN** the plugin is reported with `network`, `timeout`, `cors`,
  `http-status`, `too-large` or `invalid-json` as applicable and no frame is
  created

#### Scenario: Redirect origin

- **WHEN** the manifest request is redirected
- **THEN** the final response URL defines the manifest origin used for consent and entry containment
