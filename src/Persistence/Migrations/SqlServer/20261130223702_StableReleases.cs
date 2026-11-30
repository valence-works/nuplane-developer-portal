using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations.SqlServer
{
    /// <inheritdoc />
    public partial class StableReleases : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Memberships_OrganizationId_Id",
                table: "Memberships");

            migrationBuilder.AddUniqueConstraint(
                name: "AK_Memberships_OrganizationId_Id",
                table: "Memberships",
                columns: new[] { "OrganizationId", "Id" });

            migrationBuilder.CreateTable(
                name: "ProjectMaintainers",
                columns: table => new
                {
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProjectId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    MemberId = table.Column<Guid>(type: "uniqueidentifier", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProjectMaintainers", x => new { x.OrganizationId, x.ProjectId, x.MemberId });
                    table.ForeignKey(
                        name: "FK_ProjectMaintainers_Memberships_OrganizationId_MemberId",
                        columns: x => new { x.OrganizationId, x.MemberId },
                        principalTable: "Memberships",
                        principalColumns: new[] { "OrganizationId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ProjectMaintainers_Projects_OrganizationId_ProjectId",
                        columns: x => new { x.OrganizationId, x.ProjectId },
                        principalTable: "Projects",
                        principalColumns: new[] { "OrganizationId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "StablePromotions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProjectId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PublicationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RegistryId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Destination = table.Column<string>(type: "varchar(300)", unicode: false, maxLength: 300, nullable: false),
                    PreviousDigest = table.Column<string>(type: "varchar(71)", unicode: false, maxLength: 71, nullable: true),
                    Digest = table.Column<string>(type: "varchar(71)", unicode: false, maxLength: 71, nullable: false),
                    ActorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ActorName = table.Column<string>(type: "nvarchar(254)", maxLength: 254, nullable: false),
                    RequestedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    WriteStartedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CompletedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Error = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StablePromotions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_StablePromotions_Operations_OrganizationId_ProjectId_PublicationId",
                        columns: x => new { x.OrganizationId, x.ProjectId, x.PublicationId },
                        principalTable: "Operations",
                        principalColumns: new[] { "OrganizationId", "ProjectId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ProjectMaintainers_OrganizationId_MemberId",
                table: "ProjectMaintainers",
                columns: new[] { "OrganizationId", "MemberId" });

            migrationBuilder.CreateIndex(
                name: "IX_StablePromotions_CompletedUtc_RequestedUtc",
                table: "StablePromotions",
                columns: new[] { "CompletedUtc", "RequestedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_StablePromotions_Destination",
                table: "StablePromotions",
                column: "Destination",
                unique: true,
                filter: "[CompletedUtc] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_StablePromotions_OrganizationId_ProjectId_Destination_RequestedUtc",
                table: "StablePromotions",
                columns: new[] { "OrganizationId", "ProjectId", "Destination", "RequestedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_StablePromotions_OrganizationId_ProjectId_PublicationId",
                table: "StablePromotions",
                columns: new[] { "OrganizationId", "ProjectId", "PublicationId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ProjectMaintainers");

            migrationBuilder.DropTable(
                name: "StablePromotions");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_Memberships_OrganizationId_Id",
                table: "Memberships");

            migrationBuilder.CreateIndex(
                name: "IX_Memberships_OrganizationId_Id",
                table: "Memberships",
                columns: new[] { "OrganizationId", "Id" },
                unique: true);
        }
    }
}
