# Spec Delta

## Purpose

Provisions the 10 free CloudWatch alarms for ALB and RDS with SNS notification as a basic production safety net.

## ADDED Requirements

### Requirement: ALB alarms shall be provisioned

The system SHALL provision 5 ALB alarms (HealthyHostCount, UnHealthyHostCount, TargetResponseTime, HTTPCode_Target_5XX_Count, RequestCount) at 5-min resolution.

#### Scenario: ALB alarms exist

- **WHEN** Stage 11 is activated
- **THEN** the 5 ALB alarms are active and notify via SNS

### Requirement: RDS alarms shall be provisioned

The system SHALL provision 5 RDS alarms (CPUUtilization, FreeStorageSpace, DatabaseConnections, ReadLatency, WriteLatency) at 5-min resolution.

#### Scenario: RDS alarms exist

- **WHEN** Stage 11 is activated
- **THEN** the 5 RDS alarms are active and notify via SNS

### Requirement: Free tier limit shall be respected

The total alarm count SHALL not exceed 10 standard-resolution alarms.

#### Scenario: Within free tier

- **WHEN** alarms are provisioned
- **THEN** total count <= 10
