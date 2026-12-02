using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations.SqlServer
{
    /// <inheritdoc />
    public partial class ConnectedSystem : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddUniqueConstraint(
                name: "AK_CloudOperations_OrganizationId_Id",
                table: "CloudOperations",
                columns: new[] { "OrganizationId", "Id" });

            migrationBuilder.CreateTable(
                name: "LogicalServices",
                columns: table => new
                {
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    NameKey = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LogicalServices", x => new { x.OrganizationId, x.Id });
                    table.ForeignKey(
                        name: "FK_LogicalServices_Organizations_OrganizationId",
                        column: x => x.OrganizationId,
                        principalTable: "Organizations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ServiceEnvironments",
                columns: table => new
                {
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    NameKey = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServiceEnvironments", x => new { x.OrganizationId, x.Id });
                    table.ForeignKey(
                        name: "FK_ServiceEnvironments_Organizations_OrganizationId",
                        column: x => x.OrganizationId,
                        principalTable: "Organizations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ServicePlacements",
                columns: table => new
                {
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ServiceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EnvironmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProjectId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    HostedDeploymentId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Detached = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServicePlacements", x => new { x.OrganizationId, x.Id });
                    table.ForeignKey(
                        name: "FK_ServicePlacements_CloudOperations_OrganizationId_HostedDeploymentId",
                        columns: x => new { x.OrganizationId, x.HostedDeploymentId },
                        principalTable: "CloudOperations",
                        principalColumns: new[] { "OrganizationId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ServicePlacements_LogicalServices_OrganizationId_ServiceId",
                        columns: x => new { x.OrganizationId, x.ServiceId },
                        principalTable: "LogicalServices",
                        principalColumns: new[] { "OrganizationId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ServicePlacements_Projects_OrganizationId_ProjectId",
                        columns: x => new { x.OrganizationId, x.ProjectId },
                        principalTable: "Projects",
                        principalColumns: new[] { "OrganizationId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ServicePlacements_ServiceEnvironments_OrganizationId_EnvironmentId",
                        columns: x => new { x.OrganizationId, x.EnvironmentId },
                        principalTable: "ServiceEnvironments",
                        principalColumns: new[] { "OrganizationId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_LogicalServices_OrganizationId_NameKey",
                table: "LogicalServices",
                columns: new[] { "OrganizationId", "NameKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ServiceEnvironments_OrganizationId_NameKey",
                table: "ServiceEnvironments",
                columns: new[] { "OrganizationId", "NameKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ServicePlacements_OrganizationId_EnvironmentId",
                table: "ServicePlacements",
                columns: new[] { "OrganizationId", "EnvironmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_ServicePlacements_OrganizationId_HostedDeploymentId",
                table: "ServicePlacements",
                columns: new[] { "OrganizationId", "HostedDeploymentId" });

            migrationBuilder.CreateIndex(
                name: "IX_ServicePlacements_OrganizationId_ProjectId",
                table: "ServicePlacements",
                columns: new[] { "OrganizationId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_ServicePlacements_OrganizationId_ServiceId_EnvironmentId",
                table: "ServicePlacements",
                columns: new[] { "OrganizationId", "ServiceId", "EnvironmentId" },
                unique: true,
                filter: "[Detached] = 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ServicePlacements");

            migrationBuilder.DropTable(
                name: "LogicalServices");

            migrationBuilder.DropTable(
                name: "ServiceEnvironments");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_CloudOperations_OrganizationId_Id",
                table: "CloudOperations");
        }
    }
}
