using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations.SqlServer
{
    /// <inheritdoc />
    public partial class WorkspaceResources : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "BaseImageId",
                table: "Projects",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "FeedId",
                table: "Projects",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RegistryId",
                table: "Projects",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Repository",
                table: "Projects",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Projects",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "Resources",
                columns: table => new
                {
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Kind = table.Column<int>(type: "int", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    NameKey = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Address = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: false),
                    Credential = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Resources", x => new { x.OrganizationId, x.Id });
                    table.ForeignKey(
                        name: "FK_Resources_Organizations_OrganizationId",
                        column: x => x.OrganizationId,
                        principalTable: "Organizations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Projects_OrganizationId_BaseImageId",
                table: "Projects",
                columns: new[] { "OrganizationId", "BaseImageId" });

            migrationBuilder.CreateIndex(
                name: "IX_Projects_OrganizationId_FeedId",
                table: "Projects",
                columns: new[] { "OrganizationId", "FeedId" });

            migrationBuilder.CreateIndex(
                name: "IX_Projects_OrganizationId_RegistryId",
                table: "Projects",
                columns: new[] { "OrganizationId", "RegistryId" });

            migrationBuilder.CreateIndex(
                name: "IX_Resources_OrganizationId_Kind_NameKey",
                table: "Resources",
                columns: new[] { "OrganizationId", "Kind", "NameKey" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_Projects_Resources_OrganizationId_BaseImageId",
                table: "Projects",
                columns: new[] { "OrganizationId", "BaseImageId" },
                principalTable: "Resources",
                principalColumns: new[] { "OrganizationId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Projects_Resources_OrganizationId_FeedId",
                table: "Projects",
                columns: new[] { "OrganizationId", "FeedId" },
                principalTable: "Resources",
                principalColumns: new[] { "OrganizationId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Projects_Resources_OrganizationId_RegistryId",
                table: "Projects",
                columns: new[] { "OrganizationId", "RegistryId" },
                principalTable: "Resources",
                principalColumns: new[] { "OrganizationId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Projects_Resources_OrganizationId_BaseImageId",
                table: "Projects");

            migrationBuilder.DropForeignKey(
                name: "FK_Projects_Resources_OrganizationId_FeedId",
                table: "Projects");

            migrationBuilder.DropForeignKey(
                name: "FK_Projects_Resources_OrganizationId_RegistryId",
                table: "Projects");

            migrationBuilder.DropTable(
                name: "Resources");

            migrationBuilder.DropIndex(
                name: "IX_Projects_OrganizationId_BaseImageId",
                table: "Projects");

            migrationBuilder.DropIndex(
                name: "IX_Projects_OrganizationId_FeedId",
                table: "Projects");

            migrationBuilder.DropIndex(
                name: "IX_Projects_OrganizationId_RegistryId",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "BaseImageId",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "FeedId",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "RegistryId",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "Repository",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Projects");
        }
    }
}
