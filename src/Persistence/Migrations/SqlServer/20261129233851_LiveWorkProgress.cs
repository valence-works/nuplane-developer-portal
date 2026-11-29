using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations.SqlServer
{
    /// <inheritdoc />
    public partial class LiveWorkProgress : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "CompletedUtc",
                table: "Operations",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Stage",
                table: "Operations",
                type: "int",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Operations_OrganizationId_ProjectId_Status_CreatedUtc",
                table: "Operations",
                columns: new[] { "OrganizationId", "ProjectId", "Status", "CreatedUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Operations_OrganizationId_ProjectId_Status_CreatedUtc",
                table: "Operations");

            migrationBuilder.DropColumn(
                name: "CompletedUtc",
                table: "Operations");

            migrationBuilder.DropColumn(
                name: "Stage",
                table: "Operations");
        }
    }
}
