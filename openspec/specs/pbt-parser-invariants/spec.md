# Spec Delta — pbt-parser-invariants

## Purpose

Define Property-Based Testing invariants for critical parsers and sanitizers in the ERP: mention parsing, ID extraction, and Prisma message sanitization. These are injection surfaces in the notes and collaboration modules.

## ADDED Requirements

### Requirement: parseMentions SHALL never throw on any input

The `parseMentions` function SHALL never throw an exception for any string input, including unicode, binary, and malformed HTML.

#### Scenario: parseMentions handles arbitrary strings

- **WHEN** `parseMentions` is called with any string (including unicode, binary, empty, and malformed HTML)
- **THEN** it SHALL NOT throw an exception
- **AND** it SHALL return an array
- **Test:** Unit

### Requirement: extractMentionIds SHALL return only IDs present in input

The `extractMentionIds` function SHALL return only IDs that are present in the input string, and SHALL never return duplicates. Note: this function is async and property tests SHALL use `fc.asyncProperty`.

#### Scenario: Extracted IDs are subset of input

- **WHEN** `extractMentionIds` is called with any string
- **THEN** every returned ID SHALL be present in the input
- **AND** no ID SHALL appear more than once in the result
- **Test:** Unit

### Requirement: sanitizePrismaMessage SHALL remove injection patterns

The `sanitizePrismaMessage` function SHALL produce output that contains no script tags, event handlers, or SQL injection patterns for any input on its default production path (`includeOriginal=false`). `includeOriginal=true` is dev-only and intentionally appends the raw Prisma message.

#### Scenario: Sanitizer removes injection patterns

- **WHEN** `sanitizePrismaMessage` is called with any string containing injection patterns
- **THEN** the output SHALL NOT contain `<script`, `onerror=`, `onload=`, or SQL keywords in injection context
- **AND** the function SHALL NOT throw on any input
- **Test:** Unit

### Requirement: Parsers SHALL use recursive HTML generator

Parser property tests SHALL use `fc.letrec` to generate nested HTML structures for mention parsing.

#### Scenario: Nested HTML does not break parser

- **WHEN** `parseMentions` and `extractMentionIds` are called with deeply nested HTML containing mention spans
- **THEN** neither SHALL throw
- **AND** `extractMentionIds` SHALL correctly identify all mention IDs at any nesting depth
- **Test:** Unit
