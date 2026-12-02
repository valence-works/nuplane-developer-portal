using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations.SqlServer
{
    /// <inheritdoc />
    public partial class MonitoringRelayReconnection : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ConnectionState",
                table: "MonitoringExecutions",
                type: "nvarchar(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "NextConnectionCheckUtc",
                table: "MonitoringExecutions",
                type: "datetime2",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "RelayReconnection",
                columns: table => new
                {
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ExecutionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    NetworkReceipt = table.Column<string>(type: "nvarchar(71)", maxLength: 71, nullable: false),
                    RelayId = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: false),
                    ReconnectedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RelayReconnection", x => new { x.OrganizationId, x.ExecutionId, x.NetworkReceipt });
                    table.ForeignKey(
                        name: "FK_RelayReconnection_MonitoringExecutions_OrganizationId_ExecutionId",
                        columns: x => new { x.OrganizationId, x.ExecutionId },
                        principalTable: "MonitoringExecutions",
                        principalColumns: new[] { "OrganizationId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MonitoringExecutions_NextConnectionCheckUtc",
                table: "MonitoringExecutions",
                column: "NextConnectionCheckUtc");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RelayReconnection");

            migrationBuilder.DropIndex(
                name: "IX_MonitoringExecutions_NextConnectionCheckUtc",
                table: "MonitoringExecutions");

            migrationBuilder.DropColumn(
                name: "ConnectionState",
                table: "MonitoringExecutions");

            migrationBuilder.DropColumn(
                name: "NextConnectionCheckUtc",
                table: "MonitoringExecutions");
        }
    }
}
