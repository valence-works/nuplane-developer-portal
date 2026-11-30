using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations.SqlServer
{
    /// <inheritdoc />
    public partial class AutomaticPackageBuilds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "AutomaticBaselineId",
                table: "Operations",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "AutomaticPlanKey",
                table: "Operations",
                type: "varchar(64)",
                unicode: false,
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "PackageWatches",
                columns: table => new
                {
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProjectId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Enabled = table.Column<bool>(type: "bit", nullable: false),
                    PackageId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    VersionRange = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: false),
                    IncludePrerelease = table.Column<bool>(type: "bit", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PackageWatches", x => new { x.OrganizationId, x.ProjectId });
                    table.ForeignKey(
                        name: "FK_PackageWatches_Projects_OrganizationId_ProjectId",
                        columns: x => new { x.OrganizationId, x.ProjectId },
                        principalTable: "Projects",
                        principalColumns: new[] { "OrganizationId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Operations_AutomaticPlanKey",
                table: "Operations",
                column: "AutomaticPlanKey",
                unique: true,
                filter: "[AutomaticPlanKey] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PackageWatches");

            migrationBuilder.DropIndex(
                name: "IX_Operations_AutomaticPlanKey",
                table: "Operations");

            migrationBuilder.DropColumn(
                name: "AutomaticBaselineId",
                table: "Operations");

            migrationBuilder.DropColumn(
                name: "AutomaticPlanKey",
                table: "Operations");
        }
    }
}
