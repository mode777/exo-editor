# Spec Delta

## ADDED Requirements

### Requirement: Workspace file-operation author guidance

The author guide SHALL cover the `workspace:files` permission and the `mkdir`, `writeFile`, `deleteFile`, `deleteDirectory`, `stat` and `exists` SDK helpers, including path resolution for editors and views, create/replace/version options, deletion limits, change events and the 8 MiB / 64 MiB limits. It SHALL state the broad-write tradeoff, shall not describe a plugin cache namespace, and SHALL link the normative protocol, manifest and SDK contracts instead of restating their tables.

#### Scenario: Guide page exists

- **WHEN** an author opens the guide index
- **THEN** a workspace file-operations page is linked next to the read, listing and new-file guidance

#### Scenario: Runnable example

- **WHEN** an author follows the file-operation example with the starter template
- **THEN** the named SDK methods, permission, options and error codes exist and no shell source or private path is required

#### Scenario: Security tradeoff is explicit

- **WHEN** an author reads the permission section
- **THEN** it states that `workspace:files` can create, replace and delete any non-reserved workspace file the plugin is granted access to, not only a cache directory

#### Scenario: No special cache API

- **WHEN** the guide describes a plugin-maintained cache such as `.tenon/`
- **THEN** it uses the general directory and file operations and claims no cache lifecycle, quota or cleanup API

#### Scenario: Skill step

- **WHEN** the `create-exo-plugin` skill builds a plugin that maintains derived files
- **THEN** it includes the permission declaration, create/replace guidance and a deployed verification item for the file operations
