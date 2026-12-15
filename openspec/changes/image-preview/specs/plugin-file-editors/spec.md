# Spec Delta

## MODIFIED Requirements

### Requirement: One handler per open document

The shell SHALL mount exactly one handler frame for a document when the registry offers a matching contribution from an enabled, consented, active plugin that has `workspace:read`, SHALL load the contribution's registered editor page rather than the controller entry, and SHALL otherwise open the document in the shell's default surface (text editor, image preview or no-editor state). Selecting a handler SHALL NOT require the shell to read or decode the file first.

#### Scenario: Matching file mounts one frame

- **WHEN** the user opens a file whose path matches one registered editor
- **THEN** the shell mounts one handler frame for that document and no second frame for the same tab

#### Scenario: Highest priority candidate wins

- **WHEN** two plugins match a path with priorities `10` and `0`
- **THEN** the `10` editor is mounted and the other is only offered as an alternative

#### Scenario: No match uses the text surface

- **WHEN** no registered editor matches the path
- **THEN** the document opens in the shell's default surface for its content and no frame is mounted

#### Scenario: Editor without read permission is not selected

- **WHEN** a matching contribution belongs to a plugin that does not declare `workspace:read`
- **THEN** the contribution is not offered or mounted and the document uses the default surface

#### Scenario: Format-agnostic selection

- **WHEN** a matching file contains NUL bytes, is an image, is not valid UTF-8 or exceeds the shell's read limit
- **THEN** the plugin editor is still selected and the shell default surface's verdicts do not apply

#### Scenario: Frame cap keeps the document usable

- **WHEN** the plugin already has 20 handler frames and another matching file opens
- **THEN** the shell mounts no 21st frame, opens the file in the default surface and shows a notice naming the limit
