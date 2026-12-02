using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations.SqlServer
{
    /// <inheritdoc />
    public partial class ConnectedMonitoring : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "ProjectId",
                table: "ServicePlacements",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AddColumn<Guid>(
                name: "LocalLaunchId",
                table: "ServicePlacements",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "MonitoringExecutionId",
                table: "ServicePlacements",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ExecutionTargetId",
                table: "ServiceEnvironments",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "MonitoringExecutions",
                columns: table => new
                {
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EnvironmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ApplicationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RequestedBy = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Plan = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Fingerprint = table.Column<string>(type: "nvarchar(71)", maxLength: 71, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    Detail = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ReviewedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ApprovedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Lease = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LeaseUntilUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Revision = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MonitoringExecutions", x => new { x.OrganizationId, x.Id });
                    table.ForeignKey(
                        name: "FK_MonitoringExecutions_ServiceEnvironments_OrganizationId_EnvironmentId",
                        columns: x => new { x.OrganizationId, x.EnvironmentId },
                        principalTable: "ServiceEnvironments",
                        principalColumns: new[] { "OrganizationId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_MonitoringExecutions_ServicePlacements_OrganizationId_ApplicationId",
                        columns: x => new { x.OrganizationId, x.ApplicationId },
                        principalTable: "ServicePlacements",
                        principalColumns: new[] { "OrganizationId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "MonitoringStep",
                columns: table => new
                {
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ExecutionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ActionId = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    State = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    ProviderId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    Detail = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CompletedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Attempts = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MonitoringStep", x => new { x.OrganizationId, x.ExecutionId, x.ActionId });
                    table.ForeignKey(
                        name: "FK_MonitoringStep_MonitoringExecutions_OrganizationId_ExecutionId",
                        columns: x => new { x.OrganizationId, x.ExecutionId },
                        principalTable: "MonitoringExecutions",
                        principalColumns: new[] { "OrganizationId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ServicePlacements_OrganizationId_MonitoringExecutionId",
                table: "ServicePlacements",
                columns: new[] { "OrganizationId", "MonitoringExecutionId" });

            migrationBuilder.CreateIndex(
                name: "IX_MonitoringExecutions_OrganizationId_ApplicationId",
                table: "MonitoringExecutions",
                columns: new[] { "OrganizationId", "ApplicationId" });

            migrationBuilder.CreateIndex(
                name: "IX_MonitoringExecutions_OrganizationId_EnvironmentId",
                table: "MonitoringExecutions",
                columns: new[] { "OrganizationId", "EnvironmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_MonitoringExecutions_Status_LeaseUntilUtc",
                table: "MonitoringExecutions",
                columns: new[] { "Status", "LeaseUntilUtc" });

            migrationBuilder.AddForeignKey(
                name: "FK_ServicePlacements_MonitoringExecutions_OrganizationId_MonitoringExecutionId",
                table: "ServicePlacements",
                columns: new[] { "OrganizationId", "MonitoringExecutionId" },
                principalTable: "MonitoringExecutions",
                principalColumns: new[] { "OrganizationId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ServicePlacements_MonitoringExecutions_OrganizationId_MonitoringExecutionId",
                table: "ServicePlacements");

            migrationBuilder.DropTable(
                name: "MonitoringStep");

            migrationBuilder.DropTable(
                name: "MonitoringExecutions");

            migrationBuilder.DropIndex(
                name: "IX_ServicePlacements_OrganizationId_MonitoringExecutionId",
                table: "ServicePlacements");

            migrationBuilder.DropColumn(
                name: "LocalLaunchId",
                table: "ServicePlacements");

            migrationBuilder.DropColumn(
                name: "MonitoringExecutionId",
                table: "ServicePlacements");

            migrationBuilder.DropColumn(
                name: "ExecutionTargetId",
                table: "ServiceEnvironments");

            migrationBuilder.AlterColumn<Guid>(
                name: "ProjectId",
                table: "ServicePlacements",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);
        }
    }
}
